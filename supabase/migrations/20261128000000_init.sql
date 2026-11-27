-- RuteSales: schema, RLS, check-out RPC (HANDOVER.md bagian 3 & 4)

create type user_role as enum ('sales','supervisor','admin');
create type visit_result as enum ('order','tidak');

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  nama text not null,
  role user_role not null default 'sales',
  aktif boolean not null default true,
  created_at timestamptz not null default now()
);

create table outlets (
  id uuid primary key default gen_random_uuid(),
  kode text unique,
  nama text not null,
  area text not null,
  tipe text not null default 'Toko kelontong', -- Toko kelontong | Minimarket | Grosir | Warung
  alamat text,
  lat double precision,
  lng double precision,
  hari smallint[] not null default '{}',       -- 0=Minggu … 6=Sabtu (sama dengan JS getDay())
  sales_id uuid references profiles(id),       -- sales yang pegang outlet ini (null = belum di-assign)
  aktif boolean not null default true,
  created_at timestamptz not null default now()
);

create table products (
  id uuid primary key default gen_random_uuid(),
  sku text unique not null,
  nama text not null,
  harga numeric(14,2) not null check (harga >= 0),
  promo_pct numeric(5,2) not null default 0 check (promo_pct between 0 and 90),
  aktif boolean not null default true,
  created_at timestamptz not null default now()
);

create table visits (
  id uuid primary key default gen_random_uuid(),
  tanggal date not null default (now() at time zone 'Asia/Jakarta')::date, -- tanggal WIB
  outlet_id uuid not null references outlets(id),
  sales_id uuid not null references profiles(id),
  luar_rute boolean not null default false,
  check_in timestamptz not null default now(),
  check_out timestamptz,
  check_in_lat double precision,
  check_in_lng double precision,
  jarak_m integer,                              -- jarak check-in ke titik outlet
  foto_path text,                               -- path di Supabase Storage
  hasil visit_result,
  alasan text,
  catatan text,
  total numeric(14,2) not null default 0,
  created_at timestamptz not null default now()
);
-- satu sales hanya boleh punya satu kunjungan aktif
create unique index one_active_visit_per_sales on visits(sales_id) where check_out is null;
create index visits_tanggal_idx on visits(tanggal);

create table visit_items (
  id uuid primary key default gen_random_uuid(),
  visit_id uuid not null references visits(id) on delete cascade,
  product_id uuid not null references products(id),
  nama_snapshot text not null,                  -- simpan nama & harga saat order (harga bisa berubah)
  harga_snapshot numeric(14,2) not null,
  disc_pct numeric(5,2) not null default 0,
  qty integer not null check (qty > 0),
  subtotal numeric(14,2) not null
);
create index visit_items_visit_idx on visit_items(visit_id);

-- ---------------------------------------------------------------------------
-- Helpers

create function auth_role() returns user_role
language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid() and aktif
$$;

-- Profil dibuat otomatis saat user Auth dibuat, selalu role 'sales'.
-- Role lain diset admin / service role (user tidak bisa menaikkan role sendiri).
create function handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, nama) values (new.id, split_part(new.email, '@', 1));
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- Kolom kunjungan yang tidak boleh diisi client: tanggal & jam dari server (WIB),
-- luar_rute dihitung dari jadwal outlet.
create function visits_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  today date := (now() at time zone 'Asia/Jakarta')::date;
begin
  new.tanggal := today;
  new.check_in := now();
  new.luar_rute := not exists (
    select 1 from outlets o
    where o.id = new.outlet_id
      and o.sales_id = new.sales_id
      and extract(dow from today)::smallint = any (o.hari)
  );
  return new;
end $$;

create trigger visits_before_insert
  before insert on visits
  for each row execute function visits_before_insert();

-- ---------------------------------------------------------------------------
-- Grants: client hanya boleh insert kolom tertentu; selesai kunjungan & item
-- order hanya lewat RPC checkout_visit (total dihitung di database).

revoke all on profiles, outlets, products, visits, visit_items from anon;
revoke insert, update, delete on visits, visit_items from authenticated;
grant insert (outlet_id, sales_id) on visits to authenticated;
grant delete on visits to authenticated;

-- ---------------------------------------------------------------------------
-- RLS

alter table profiles enable row level security;
alter table outlets enable row level security;
alter table products enable row level security;
alter table visits enable row level security;
alter table visit_items enable row level security;

create policy profiles_select on profiles for select to authenticated
  using (id = auth.uid() or auth_role() in ('supervisor','admin'));
create policy profiles_admin_insert on profiles for insert to authenticated
  with check (auth_role() = 'admin');
create policy profiles_admin_update on profiles for update to authenticated
  using (auth_role() = 'admin') with check (auth_role() = 'admin');

-- outlets & products: tidak ada policy delete (nonaktifkan, bukan hapus)
create policy outlets_select on outlets for select to authenticated
  using (aktif or auth_role() in ('supervisor','admin'));
create policy outlets_admin_insert on outlets for insert to authenticated
  with check (auth_role() = 'admin');
create policy outlets_admin_update on outlets for update to authenticated
  using (auth_role() = 'admin') with check (auth_role() = 'admin');

create policy products_select on products for select to authenticated
  using (aktif or auth_role() in ('supervisor','admin'));
create policy products_admin_insert on products for insert to authenticated
  with check (auth_role() = 'admin');
create policy products_admin_update on products for update to authenticated
  using (auth_role() = 'admin') with check (auth_role() = 'admin');

create policy visits_select on visits for select to authenticated
  using (sales_id = auth.uid() or auth_role() in ('supervisor','admin'));
create policy visits_insert_own on visits for insert to authenticated
  with check (
    sales_id = auth.uid()
    and auth_role() = 'sales'
    and exists (select 1 from outlets o where o.id = outlet_id and o.aktif)
  );
-- "Batalkan check-in": pemilik selama masih aktif; admin boleh hapus
create policy visits_delete on visits for delete to authenticated
  using ((sales_id = auth.uid() and check_out is null) or auth_role() = 'admin');

create policy visit_items_select on visit_items for select to authenticated
  using (exists (select 1 from visits v where v.id = visit_id));

-- ---------------------------------------------------------------------------
-- Check-out (dengan / tanpa order) dalam satu transaksi.
-- p_items: [{"product_id": uuid, "qty": int}, ...]; harga & promo diambil dari DB.

create function checkout_visit(
  p_visit_id uuid,
  p_hasil visit_result,
  p_items jsonb default '[]'::jsonb,
  p_alasan text default null,
  p_catatan text default null
) returns numeric
language plpgsql security definer set search_path = public as $$
declare
  v visits%rowtype;
  v_total numeric(14,2) := 0;
  v_expected int;
  v_inserted int;
begin
  select * into v from visits where id = p_visit_id for update;
  if not found or v.sales_id is distinct from auth.uid() then
    raise exception 'Kunjungan tidak ditemukan' using errcode = 'P0002';
  end if;
  if v.check_out is not null then
    raise exception 'Kunjungan sudah check-out' using errcode = 'P0001';
  end if;
  if p_catatan is not null and char_length(p_catatan) > 300 then
    raise exception 'Catatan maksimal 300 karakter' using errcode = '22001';
  end if;

  if p_hasil = 'order' then
    with agg as (
      select i.product_id, sum(i.qty)::int as qty
      from jsonb_to_recordset(coalesce(p_items, '[]'::jsonb)) as i(product_id uuid, qty int)
      where i.qty > 0
      group by i.product_id
    )
    select count(*) into v_expected from agg;

    with agg as (
      select i.product_id, sum(i.qty)::int as qty
      from jsonb_to_recordset(coalesce(p_items, '[]'::jsonb)) as i(product_id uuid, qty int)
      where i.qty > 0
      group by i.product_id
    ), ins as (
      insert into visit_items (visit_id, product_id, nama_snapshot, harga_snapshot, disc_pct, qty, subtotal)
      select p_visit_id, p.id, p.nama, p.harga, p.promo_pct, agg.qty,
             round(agg.qty * p.harga * (1 - p.promo_pct / 100), 2)
      from agg join products p on p.id = agg.product_id and p.aktif
      returning subtotal
    )
    select count(*), coalesce(sum(subtotal), 0) into v_inserted, v_total from ins;

    if v_inserted <> v_expected then
      raise exception 'Ada produk yang tidak aktif atau tidak dikenal' using errcode = 'P0001';
    end if;
    if v_total <= 0 then
      raise exception 'Order kosong: isi minimal satu produk' using errcode = 'P0001';
    end if;

    update visits
      set hasil = 'order', total = v_total, alasan = null,
          catatan = nullif(trim(p_catatan), ''), check_out = now()
      where id = p_visit_id;
  else
    if p_alasan is null or p_alasan not in (
      'Stok masih banyak', 'Toko tutup', 'Pemilik tidak ada',
      'Harga kurang cocok', 'Sudah order ke distributor lain', 'Lainnya'
    ) then
      raise exception 'Pilih alasan tanpa order' using errcode = 'P0001';
    end if;
    update visits
      set hasil = 'tidak', total = 0, alasan = p_alasan,
          catatan = nullif(trim(p_catatan), ''), check_out = now()
      where id = p_visit_id;
  end if;

  return v_total;
end $$;

revoke execute on function checkout_visit(uuid, visit_result, jsonb, text, text) from public, anon;
grant execute on function checkout_visit(uuid, visit_result, jsonb, text, text) to authenticated;
revoke execute on function handle_new_user() from public, anon, authenticated;
revoke execute on function visits_before_insert() from public, anon, authenticated;

-- Tinjauan data offline yang bentrok dengan data server (Fase 3b, pilihan owner: hanya yang bentrok).
-- Contoh: check-out offline untuk kunjungan yang sudah di-check-out / dihapus di server, atau batal
-- offline untuk kunjungan yang sudah selesai. Data offline tidak dibuang diam-diam: disimpan di sini,
-- lalu supervisor / admin memilih Terapkan (pakai data offline) atau Tolak (data server tetap).

create type review_status as enum ('menunggu', 'diterapkan', 'ditolak');

create table sync_reviews (
  id uuid primary key default gen_random_uuid(),
  visit_id uuid not null,                       -- tanpa FK: kunjungannya bisa sudah dihapus di server
  sales_id uuid not null references profiles(id),
  outlet_nama text not null,
  jenis text not null check (jenis in ('checkout', 'cancel')),
  alasan text not null,                         -- kenapa perlu ditinjau
  payload jsonb not null,                       -- data offline (hasil, items, alasan, catatan, check_out)
  status review_status not null default 'menunggu',
  created_at timestamptz not null default now(),
  reviewed_by uuid references profiles(id),
  reviewed_at timestamptz,
  catatan_review text
);
-- Kirim ulang langkah yang sama tidak membuat tinjauan ganda.
create unique index sync_reviews_once on sync_reviews (visit_id, jenis, md5(payload::text));
create index sync_reviews_status_idx on sync_reviews (status, created_at desc);

alter table sync_reviews enable row level security;
create policy sync_reviews_select on sync_reviews for select to authenticated
  using (sales_id = auth.uid() or auth_role() in ('supervisor', 'admin'));
-- Tidak ada policy insert/update: hanya lewat fungsi di bawah.
revoke all on sync_reviews from anon;
grant select on sync_reviews to authenticated;
grant select, insert, update, delete on sync_reviews to service_role;

-- ---------------------------------------------------------------------------
-- Inti check-out, dipakai checkout_visit (sales) dan resolve_sync_review (Terapkan).
-- Menghitung ulang item dari harga di database, mengganti item lama kalau ada.

create function apply_checkout(
  p_visit_id uuid,
  p_hasil visit_result,
  p_items jsonb,
  p_alasan text,
  p_catatan text,
  p_check_out timestamptz,
  p_ref timestamptz  -- patokan "sekarang" untuk menilai jam HP (now() saat sinkron, waktu diterima saat Terapkan)
) returns numeric
language plpgsql security definer set search_path = public as $$
declare
  v visits%rowtype;
  v_total numeric(14,2) := 0;
  v_expected int;
  v_inserted int;
  v_out timestamptz;
  v_koreksi boolean;
begin
  select * into v from visits where id = p_visit_id for update;
  if not found then
    raise exception 'Kunjungan tidak ditemukan' using errcode = 'P0002';
  end if;
  if p_catatan is not null and char_length(p_catatan) > 300 then
    raise exception 'Catatan maksimal 300 karakter' using errcode = '22001';
  end if;

  if p_check_out between p_ref - interval '24 hours' and p_ref + interval '5 minutes' then
    v_out := greatest(least(p_check_out, p_ref), v.check_in);
    v_koreksi := v.jam_dikoreksi;
  else
    v_out := greatest(p_ref, v.check_in);
    v_koreksi := v.jam_dikoreksi or p_check_out is not null;
  end if;

  delete from visit_items where visit_id = p_visit_id;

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
          catatan = nullif(trim(p_catatan), ''), check_out = v_out, jam_dikoreksi = v_koreksi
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
          catatan = nullif(trim(p_catatan), ''), check_out = v_out, jam_dikoreksi = v_koreksi
      where id = p_visit_id;
  end if;

  return v_total;
end $$;
revoke execute on function apply_checkout(uuid, visit_result, jsonb, text, text, timestamptz, timestamptz) from public, anon, authenticated;

-- checkout_visit (sales): cek pemilik & belum check-out, lalu apply_checkout. Signature tidak berubah.
create or replace function checkout_visit(
  p_visit_id uuid,
  p_hasil visit_result,
  p_items jsonb default '[]'::jsonb,
  p_alasan text default null,
  p_catatan text default null,
  p_check_out timestamptz default null
) returns numeric
language plpgsql security definer set search_path = public as $$
declare
  v visits%rowtype;
begin
  select * into v from visits where id = p_visit_id for update;
  if not found or v.sales_id is distinct from auth.uid() then
    raise exception 'Kunjungan tidak ditemukan' using errcode = 'P0002';
  end if;
  if v.check_out is not null then
    raise exception 'Kunjungan sudah check-out' using errcode = 'P0001';
  end if;
  return apply_checkout(p_visit_id, p_hasil, p_items, p_alasan, p_catatan, p_check_out, now());
end $$;

-- ---------------------------------------------------------------------------
-- Sales (lewat /api/sync): simpan data offline yang bentrok untuk ditinjau. Idempoten.
create function submit_sync_review(
  p_visit_id uuid,
  p_outlet_nama text,
  p_jenis text,
  p_alasan text,
  p_payload jsonb
) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth_role() is distinct from 'sales' then
    raise exception 'Hanya sales' using errcode = '42501';
  end if;
  -- Kunjungan yang masih ada harus milik sales ini.
  if exists (select 1 from visits where id = p_visit_id and sales_id is distinct from auth.uid()) then
    raise exception 'Kunjungan tidak ditemukan' using errcode = 'P0002';
  end if;
  insert into sync_reviews (visit_id, sales_id, outlet_nama, jenis, alasan, payload)
  values (p_visit_id, auth.uid(), left(p_outlet_nama, 120), p_jenis, left(p_alasan, 300), p_payload)
  on conflict (visit_id, jenis, md5(payload::text)) do nothing;
end $$;
revoke execute on function submit_sync_review(uuid, text, text, text, jsonb) from public, anon;
grant execute on function submit_sync_review(uuid, text, text, text, jsonb) to authenticated;

-- Supervisor / admin: Terapkan (data offline dipakai) atau Tolak (data server tetap).
create function resolve_sync_review(p_id uuid, p_terapkan boolean, p_catatan text default null) returns void
language plpgsql security definer set search_path = public as $$
declare
  r sync_reviews%rowtype;
begin
  if auth_role() not in ('supervisor', 'admin') then
    raise exception 'Hanya supervisor atau admin' using errcode = '42501';
  end if;
  select * into r from sync_reviews where id = p_id for update;
  if not found or r.status <> 'menunggu' then
    raise exception 'Tinjauan tidak ditemukan atau sudah diputuskan' using errcode = 'P0002';
  end if;

  if p_terapkan then
    if not exists (select 1 from visits where id = r.visit_id) then
      raise exception 'Kunjungan sudah tidak ada di server, data offline tidak bisa diterapkan. Pilih Tolak.' using errcode = 'P0001';
    end if;
    if r.jenis = 'checkout' then
      perform apply_checkout(
        r.visit_id,
        (r.payload->>'hasil')::visit_result,
        coalesce(r.payload->'items', '[]'::jsonb),
        r.payload->>'alasan',
        r.payload->>'catatan',
        (r.payload->>'check_out')::timestamptz,
        r.created_at
      );
    else
      delete from visits where id = r.visit_id;
    end if;
  end if;

  update sync_reviews
    set status = case when p_terapkan then 'diterapkan'::review_status else 'ditolak'::review_status end,
        reviewed_by = auth.uid(), reviewed_at = now(), catatan_review = nullif(trim(p_catatan), '')
    where id = p_id;
end $$;
revoke execute on function resolve_sync_review(uuid, boolean, text) from public, anon;
grant execute on function resolve_sync_review(uuid, boolean, text) to authenticated;

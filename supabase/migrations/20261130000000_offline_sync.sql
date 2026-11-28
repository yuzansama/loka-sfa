-- Fase 3b: kunjungan yang dicatat offline lalu disinkron belakangan.
-- * ID kunjungan dibuat di HP (supaya kirim ulang tidak membuat data ganda).
-- * Jam check-in / check-out boleh dari HP, kalau masuk akal: tidak lebih dari 24 jam lalu dan
--   tidak lebih dari 5 menit di masa depan. Di luar itu dipakai jam server dan kunjungan ditandai
--   jam_dikoreksi (data lapangan tidak dibuang).
-- * Tanggal & luar_rute dihitung dari jam check-in, bukan hari sinkron.
-- * "Dicatat offline" = created_at (diterima server) jauh setelah check_in; tidak perlu kolom baru.

alter table visits
  add column check_in_client timestamptz,
  add column jam_dikoreksi boolean not null default false;

grant insert (id, check_in_client) on visits to authenticated;

-- Jam dari HP dipakai kalau dalam rentang wajar; sedikit di masa depan (selisih jam HP) dipotong ke now().
create function client_time_ok(t timestamptz) returns boolean
language sql stable set search_path = public as $$
  select t is not null and t between now() - interval '24 hours' and now() + interval '5 minutes'
$$;
revoke execute on function client_time_ok(timestamptz) from public, anon;
grant execute on function client_time_ok(timestamptz) to authenticated, service_role;

create or replace function visits_before_insert() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  o outlets%rowtype;
begin
  select * into o from outlets where id = new.outlet_id;
  if client_time_ok(new.check_in_client) then
    new.check_in := least(new.check_in_client, now());
    new.jam_dikoreksi := false;
  else
    new.check_in := now();
    new.jam_dikoreksi := new.check_in_client is not null;
  end if;
  new.tanggal := (new.check_in at time zone 'Asia/Jakarta')::date;
  -- luar rute kecuali outlet ini milik sales tsb DAN terjadwal di hari check-in
  new.luar_rute := coalesce(not (o.sales_id = new.sales_id and extract(dow from new.tanggal)::smallint = any (o.hari)), true);
  new.jarak_m := case
    when new.check_in_lat is not null and o.lat is not null and o.lng is not null
      then distance_m(o.lat, o.lng, new.check_in_lat, new.check_in_lng)
  end;
  return new;
end $$;
revoke execute on function visits_before_insert() from public, anon, authenticated;

-- checkout_visit mendapat parameter jam check-out dari HP. Signature lama di-drop supaya tidak ada
-- dua overload (panggilan 5 argumen dari app lama tetap jalan lewat default p_check_out = null).
drop function checkout_visit(uuid, visit_result, jsonb, text, text);

create function checkout_visit(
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
  v_total numeric(14,2) := 0;
  v_expected int;
  v_inserted int;
  v_out timestamptz;
  v_koreksi boolean;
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

  if client_time_ok(p_check_out) then
    v_out := greatest(least(p_check_out, now()), v.check_in);
    v_koreksi := v.jam_dikoreksi;
  else
    v_out := greatest(now(), v.check_in);
    v_koreksi := v.jam_dikoreksi or p_check_out is not null;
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

revoke execute on function checkout_visit(uuid, visit_result, jsonb, text, text, timestamptz) from public, anon;
grant execute on function checkout_visit(uuid, visit_result, jsonb, text, text, timestamptz) to authenticated;

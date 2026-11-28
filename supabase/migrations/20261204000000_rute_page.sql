-- Semua data halaman Rute dalam satu panggilan (uji skalabilitas SC-07).
-- Sebelumnya tiap buka Rute = 8 query PostgREST terpisah; di 500 sales bersamaan API gateway Supabase time-out.
-- SECURITY INVOKER (bawaan): RLS tetap berlaku persis seperti query lama, sales hanya melihat datanya sendiri.
create or replace function rute_page(p_tanggal date, p_hari smallint, p_review_since timestamptz, p_pola text default null)
returns jsonb
language sql
stable
set search_path = public
as $$
  with mine as (
    select o.id, o.nama, o.area, o.tipe, o.lat, o.lng, o.hari, o.sales_id
    from outlets o
    where o.aktif and o.sales_id = auth.uid()
  )
  select jsonb_build_object(
    -- Outlet terjadwal hari itu.
    'route', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'nama', m.nama, 'area', m.area, 'tipe', m.tipe, 'lat', m.lat, 'lng', m.lng) order by m.area, m.nama)
      from mine m where p_hari = any (m.hari)), '[]'),
    -- Outlet milik sales (semua hari): data offline dan area kerjanya.
    'mine', coalesce((select jsonb_agg(to_jsonb(m) order by m.area, m.nama) from mine m), '[]'),
    'visits', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', v.id, 'outlet_id', v.outlet_id, 'check_in', v.check_in, 'check_out', v.check_out, 'hasil', v.hasil,
        'total', v.total, 'alasan', v.alasan, 'check_in_lat', v.check_in_lat, 'check_in_lng', v.check_in_lng,
        'outlets', case when o.id is null then null
                   else jsonb_build_object('id', o.id, 'nama', o.nama, 'area', o.area, 'tipe', o.tipe, 'lat', o.lat, 'lng', o.lng) end
      ) order by v.check_in desc)
      from visits v left join outlets o on o.id = v.outlet_id
      where v.sales_id = auth.uid() and v.tanggal = p_tanggal), '[]'),
    -- Kunjungan yang belum check-out (terbaru).
    'active', (
      select jsonb_build_object('id', v.id, 'outlet_id', v.outlet_id, 'check_in', v.check_in, 'foto_path', v.foto_path, 'outlet_nama', o.nama)
      from visits v left join outlets o on o.id = v.outlet_id
      where v.sales_id = auth.uid() and v.check_out is null
      order by v.check_in desc limit 1),
    'products', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'sku', p.sku, 'nama', p.nama, 'harga', p.harga, 'promo_pct', p.promo_pct) order by p.nama)
      from products p where p.aktif), '[]'),
    -- Data offline yang bentrok dan sedang / sudah ditinjau supervisor.
    'reviews', coalesce((
      select jsonb_agg(jsonb_build_object('id', r.id, 'outlet_nama', r.outlet_nama, 'status', r.status, 'catatan_review', r.catatan_review) order by r.created_at desc)
      from (select * from sync_reviews s where s.sales_id = auth.uid() and s.created_at >= p_review_since order by s.created_at desc limit 5) r), '[]'),
    -- Outlet lain di area kerjanya, untuk kunjungan luar rute (maks 200).
    'nearby', coalesce((
      select jsonb_agg(to_jsonb(n) order by n.nama)
      from (select o.id, o.nama, o.area, o.tipe, o.lat, o.lng, o.hari, o.sales_id from outlets o
            where o.aktif and o.area in (select area from mine) and o.sales_id is distinct from auth.uid()
            order by o.nama limit 200) n), '[]'),
    -- Hasil pencarian luar rute (?cari=), pola ILIKE sudah di-escape di aplikasi; null = tidak mencari.
    'found', case when p_pola is null then null else coalesce((
      select jsonb_agg(to_jsonb(f) order by f.nama)
      from (select o.id, o.nama, o.area, o.tipe, o.lat, o.lng, o.hari, o.sales_id from outlets o
            where o.aktif and o.nama ilike p_pola order by o.nama limit 20) f), '[]') end
  )
$$;

revoke execute on function rute_page(date, smallint, timestamptz, text) from public, anon;
grant execute on function rute_page(date, smallint, timestamptz, text) to authenticated;

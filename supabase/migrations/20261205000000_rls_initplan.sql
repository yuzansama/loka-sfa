-- Uji skalabilitas SC-08: kebijakan RLS memanggil auth_role() / auth.uid() untuk SETIAP baris.
-- auth_role() sendiri menjalankan query ke profiles, jadi satu buka halaman Rute = ribuan query kecil
-- dan CPU database penuh di ±100 sales bersamaan. Dibungkus (select ...) supaya Postgres menghitungnya
-- sekali per query (initPlan), bukan per baris. Isi aturannya tidak berubah.

alter policy outlets_admin_insert on outlets with check ((select auth_role()) = 'admin');
alter policy outlets_admin_update on outlets using ((select auth_role()) = 'admin') with check ((select auth_role()) = 'admin');
alter policy outlets_select on outlets
  using ((aktif and (select auth_role()) is not null) or (select auth_role()) in ('supervisor', 'admin'));
alter policy outlets_select_own_request on outlets using (diajukan_oleh = (select auth.uid()));

alter policy products_admin_insert on products with check ((select auth_role()) = 'admin');
alter policy products_admin_update on products using ((select auth_role()) = 'admin') with check ((select auth_role()) = 'admin');
alter policy products_select on products
  using ((aktif and (select auth_role()) is not null) or (select auth_role()) in ('supervisor', 'admin'));

alter policy profiles_admin_insert on profiles with check ((select auth_role()) = 'admin');
alter policy profiles_admin_update on profiles using ((select auth_role()) = 'admin') with check ((select auth_role()) = 'admin');
alter policy profiles_select on profiles using (id = (select auth.uid()) or (select auth_role()) in ('supervisor', 'admin'));

alter policy sync_reviews_select on sync_reviews using (sales_id = (select auth.uid()) or (select auth_role()) in ('supervisor', 'admin'));

alter policy visits_select on visits using (sales_id = (select auth.uid()) or (select auth_role()) in ('supervisor', 'admin'));
alter policy visits_delete on visits
  using ((sales_id = (select auth.uid()) and check_out is null) or (select auth_role()) = 'admin');
alter policy visits_insert_own on visits
  with check (
    sales_id = (select auth.uid())
    and (select auth_role()) = 'sales'
    and exists (select 1 from outlets o where o.id = outlet_id and o.aktif)
  );

-- Kolom yang dipakai halaman Rute untuk mencari data milik sales (sebelumnya seq scan seluruh tabel).
create index if not exists outlets_sales_idx on outlets (sales_id) where aktif;
create index if not exists outlets_area_idx on outlets (area) where aktif;
create index if not exists visits_sales_tanggal_idx on visits (sales_id, tanggal);

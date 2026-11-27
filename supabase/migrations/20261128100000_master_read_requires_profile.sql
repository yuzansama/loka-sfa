-- Outlet & produk aktif hanya boleh dibaca user yang punya profil aktif di database company INI.
-- Sebelumnya cukup "authenticated": token sah dari project lain yang kebetulan memakai JWT secret
-- yang sama (mis. dua Supabase lokal) bisa membaca daftar outlet/produk. Di project hosted secret-nya
-- berbeda, tapi aturan ini membuat pemisahan antar company tidak bergantung pada itu.

drop policy outlets_select on outlets;
create policy outlets_select on outlets for select to authenticated
  using ((aktif and auth_role() is not null) or auth_role() in ('supervisor','admin'));

drop policy products_select on products;
create policy products_select on products for select to authenticated
  using ((aktif and auth_role() is not null) or auth_role() in ('supervisor','admin'));

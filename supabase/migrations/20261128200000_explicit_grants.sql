-- Hak akses tabel ditulis eksplisit.
-- Supabase lokal memberi role API (authenticated, service_role) akses ke semua tabel di
-- schema public secara default; project hosted baru tidak. Tanpa ini, user yang sudah login
-- di hosted tidak bisa membaca profilnya sendiri ("Akun tidak aktif").
-- Baris mana yang boleh dilihat/diubah tetap diatur RLS. TRUNCATE sengaja tidak diberikan
-- (TRUNCATE melewati RLS).

grant select, insert, update, delete on profiles, outlets, products to authenticated;
grant select on visits, visit_items to authenticated;
-- Tulis kunjungan hanya lewat kolom ini + RPC checkout_visit (lihat migration init).
grant insert (outlet_id, sales_id) on visits to authenticated;
grant delete on visits to authenticated;

-- Script admin (users:create, check:db) memakai service_role.
grant select, insert, update, delete on profiles, outlets, products, visits, visit_items to service_role;

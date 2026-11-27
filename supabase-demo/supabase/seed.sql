-- Seed company contoh kedua ("demo", Surabaya) untuk menguji database terpisah per company.
-- Sengaja berbeda dari seed utama (Jember) supaya data yang tertukar langsung kelihatan.
-- MN-001 dan MY-1L dipertahankan (harga sama) karena dipakai `pnpm check:db`.

insert into products (sku,nama,harga,promo_pct) values
('MN-001','Mi Goreng Spesial (dus 40)',115000,5),
('MY-1L','Minyak Goreng 1L (dus 12)',228000,3),
('SR-500','Sirup Jeruk Demo 500ml (dus 12)',132000,0),
('BS-025','Beras Demo 25kg (karung)',335000,2);

insert into outlets (kode,nama,area,tipe,alamat,hari) values
('SBY-001','Toko Demo Gubeng','Gubeng','Toko kelontong','Jl. Raya Gubeng 10','{0,1,2,3,4,5,6}'),
('SBY-002','Warung Demo Wonokromo','Wonokromo','Warung','Jl. Wonokromo 5','{0,1,2,3,4,5,6}'),
('SBY-003','Grosir Demo Tegalsari','Tegalsari','Grosir','Jl. Tegalsari 77','{0,1,2,3,4,5,6}');

-- Seed data development (HANDOVER.md bagian 8).
-- User test & sales_id outlet dibuat lewat `pnpm users:create` (lihat README).

insert into products (sku,nama,harga,promo_pct) values
('MN-001','Mi Goreng Spesial (dus 40)',115000,5),
('KP-220','Kopi Sachet 3in1 (renceng)',24000,0),
('TH-450','Teh Botol 450ml (dus 24)',98000,10),
('SB-085','Sabun Mandi 85g (lusin)',46000,0),
('DT-800','Deterjen Bubuk 800g (dus 12)',210000,0),
('MY-1L','Minyak Goreng 1L (dus 12)',228000,3);

insert into outlets (kode,nama,area,tipe,alamat,hari) values
('OT-001','Toko Sumber Rejeki','Kaliwates','Toko kelontong','Jl. Gajah Mada 112','{1,3,5}'),
('OT-002','Warung Bu Siti','Kaliwates','Warung','Jl. Hayam Wuruk 8','{2,5}'),
('OT-003','Grosir Makmur Abadi','Sumbersari','Grosir','Jl. Kalimantan 45','{1,5}'),
('OT-004','Minimarket Sinar Pagi','Sumbersari','Minimarket','Jl. Jawa 21','{3,5}'),
('OT-005','Toko Barokah','Patrang','Toko kelontong','Jl. Mastrip 3','{5}'),
('OT-006','Toko Dua Saudara','Patrang','Toko kelontong','Jl. Slamet Riyadi 77','{2,4,5}'),
('OT-007','Warung Pojok Pak Darmo','Kaliwates','Warung','Jl. Diponegoro 9','{1,4}'),
('OT-008','Toko Jaya Mandiri','Sumbersari','Grosir','Jl. Sumatra 60','{2,6}');

# HANDOVER — RuteSales (Sales Force Automation)

Dokumen ini untuk Claude Code. Tujuan: membangun ulang prototype RuteSales menjadi web app production-ready, disimpan di Git (GitHub), dan di-deploy ke Vercel.

File referensi di folder `prototype/`:
- `index.html`: prototype asli. Memakai runtime database khusus claude.ai (`claude.use("db")`), jadi **tidak jalan** kalau dibuka di luar claude.ai.
- `standalone.html`: prototype yang sama dengan database tiruan di memori plus data contoh. Bisa dibuka langsung di browser atau di-serve lokal. **Pakai file ini** untuk melihat alur dan tampilan, dan sebagai target Study di Craft Anything (lihat bagian 12).

Keduanya acuan alur dan tampilan, **bukan** basis kode. Lapisan data harus ditulis ulang total ke Supabase.

---

## 1. Ringkasan produk

RuteSales adalah aplikasi SFA untuk distributor (FMCG) dengan 3 peran:

| Peran | Kebutuhan utama |
|---|---|
| **Sales** (pakai HP di lapangan) | Lihat rute hari ini, check-in di outlet, ambil order, check-out (dengan atau tanpa order + alasan) |
| **Supervisor** | Dashboard tim real-time: compliance, strike rate, penjualan, log kunjungan |
| **Admin** | Kelola master data: outlet, jadwal kunjungan, produk, harga, promo, user |

Bahasa UI: **Bahasa Indonesia**. Mata uang: Rupiah (`Rp 1.234.567`, format `id-ID`). Zona waktu bisnis: **Asia/Jakarta (WIB)**. Semua "tanggal kunjungan" dihitung di WIB, bukan UTC.

---

## 2. Stack (sudah diputuskan)

- **Next.js** (App Router) + **TypeScript** (strict)
- **Supabase**: Postgres, Auth (email + password / magic link), Storage (foto toko), Row Level Security
- **Tailwind CSS** untuk styling
- **Zod** untuk validasi input di server
- Deploy: **Vercel** (hubungkan Supabase lewat Vercel Marketplace integration atau set env manual)
- Package manager: pnpm

Gunakan versi stabil terbaru dari masing-masing. Cek dokumentasi resmi terkini untuk setup `@supabase/ssr` di Next.js App Router (nama env var key Supabase bisa `ANON_KEY` atau `PUBLISHABLE_KEY` tergantung versi project, ikuti yang berlaku).

Prinsip:
- Semua penulisan data lewat **Server Actions / Route Handlers**, bukan langsung dari client ke tabel, supaya total order dihitung ulang di server.
- RLS tetap wajib aktif di semua tabel sebagai lapisan pengaman kedua.
- Mobile-first. Mayoritas sales pakai HP Android kelas menengah di jaringan lambat.

---

## 3. Skema database

Buat sebagai migration Supabase (`supabase/migrations/*.sql`).

```sql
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
  tanggal date not null,                        -- tanggal WIB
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
```

### RLS (ringkasan aturan)
Buat helper `auth_role()` yang mengembalikan role dari `profiles` untuk `auth.uid()`.

| Tabel | Sales | Supervisor | Admin |
|---|---|---|---|
| profiles | baca diri sendiri | baca semua | baca/tulis semua |
| outlets, products | baca (yang `aktif`) | baca | baca/tulis |
| visits | baca/tulis **milik sendiri** saja; update hanya selama `check_out is null` | baca semua | baca semua, hapus |
| visit_items | ikut visit induknya | baca semua | baca semua |

Hapus kunjungan ("Batalkan check-in") hanya diizinkan untuk sales pemilik selama `check_out is null`.

---

## 4. Aturan bisnis

1. **Rute hari ini** = outlet `aktif` dengan `hari` berisi hari-ke (WIB) dari tanggal yang dipilih **dan** `sales_id = user saat ini`. Urutkan per area, lalu nama.
2. **Check-in**: membuat `visits` baru dengan `check_out = null`. Ditolak kalau sales masih punya kunjungan aktif (index unik di atas, tampilkan pesan ramah).
3. **Kunjungan luar rute**: sales bisa pilih outlet lain mana pun, set `luar_rute = true`.
4. **Ambil order**: daftar produk aktif dengan stepper qty. Subtotal per baris = `qty × harga × (1 − promo_pct/100)`. Server **menghitung ulang** dari harga di DB; jangan percaya total dari client.
5. **Check-out dengan order**: hanya jika total > 0. Simpan `visit_items` + `total`, `hasil='order'`, `check_out=now()`. Lakukan dalam satu transaksi (pakai Postgres function/RPC).
6. **Check-out tanpa order**: wajib alasan, pilih dari: Stok masih banyak, Toko tutup, Pemilik tidak ada, Harga kurang cocok, Sudah order ke distributor lain, Lainnya. `hasil='tidak'`.
7. **Catatan kunjungan**: opsional, maks 300 karakter.

### KPI (dashboard, per tanggal; filter opsional per sales/area)
- **Visit compliance** = outlet terjadwal yang dikunjungi ÷ total outlet terjadwal
- **Strike rate** = kunjungan dengan hasil `order` ÷ kunjungan selesai (`check_out` tidak null)
- **Total penjualan** = Σ `total` kunjungan `order`
- **Rata-rata nilai order** = total penjualan ÷ jumlah order
- **Durasi kunjungan rata-rata** = rata-rata (`check_out − check_in`) dalam menit
- **Sedang di lapangan** = jumlah kunjungan dengan `check_out is null`
- Tabel **per salesman**: kunjungan, order, strike rate, penjualan (urut penjualan tertinggi)
- **Produk terlaris**: Σ subtotal per produk, top 6, bar horizontal
- **Log kunjungan**: jam, outlet, sales, status, alasan, durasi, nilai (urut terbaru)

Dashboard harus update real-time (Supabase Realtime pada tabel `visits`), atau minimal auto-refresh tiap 30 detik.

---

## 5. Halaman

| Route | Peran | Isi |
|---|---|---|
| `/login` | semua | Login email |
| `/rute` | sales | Pilih tanggal (default hari ini WIB), progress bar "X dari Y outlet selesai", daftar outlet bernomor + status, tombol check-in / lanjutkan, dropdown kunjungan luar rute |
| `/kunjungan/[id]` | sales | Panel kunjungan: jam check-in, durasi berjalan, daftar produk + stepper, total, catatan, simpan order / check-out tanpa order, batalkan check-in |
| `/dashboard` | supervisor, admin | KPI + tabel di atas; filter tanggal, sales, area |
| `/master/outlet` | admin | CRUD outlet: kode, nama, area, tipe, alamat, titik lokasi (lat/lng), hari kunjungan (checkbox Sen–Min), sales pemegang, aktif |
| `/master/produk` | admin | CRUD produk: SKU, nama, harga, promo %, aktif |
| `/master/user` | admin | Undang user, set nama & role, nonaktifkan |

Redirect setelah login: sales → `/rute`, lainnya → `/dashboard`.

---

## 6. Desain UI

Ikuti prototype:
- **Dark theme** saja (tidak perlu toggle).
- Palet **ramah buta warna** (Okabe-Ito). Status **selalu** pakai ikon + teks, jangan hanya warna.

| Token | Hex | Pakai untuk |
|---|---|---|
| bg | `#0e1320` | latar |
| panel | `#161d2d` | kartu |
| panel2 | `#1c2538` | input, chip |
| line | `#2a3550` | border |
| ink | `#e9edf5` | teks |
| mute | `#9ba7bf` | teks sekunder |
| blue | `#56B4E9` | aksi utama, status "Sedang dikunjungi" (◉) |
| green | `#2FBF8F` | status "Order" (✓), progress |
| verm | `#E8743B` | status "Tanpa order" (✕), aksi peringatan |
| orange | `#E69F00` | bar produk terlaris |
| yellow | `#F0E442` | label promo |

- Status "Belum dikunjungi" = abu-abu, ikon ○.
- Font: **Inter Tight** (judul, angka KPI) + **Inter** (teks). Angka pakai `tabular-nums`, rata kanan.
- Target sentuh minimal 44px, input 16px (supaya iOS tidak zoom).
- Tabel di layar < 600px berubah jadi kartu bertumpuk (lihat class `.stack` di prototype).

---

## 7. Fase pengerjaan

Kerjakan per fase. Setiap fase: commit kecil-kecil, pastikan `pnpm build` dan lint lolos, update README.

**Fase 1 — MVP (setara prototype)**
- Setup Next.js + Tailwind + Supabase, migration, RLS, seed data
- Auth + role-based redirect + middleware proteksi route
- `/rute`, `/kunjungan/[id]`, `/dashboard`, `/master/outlet`, `/master/produk`
- Deploy ke Vercel

**Fase 2 — Validasi lapangan**
- Geo-tag saat check-in (`navigator.geolocation`, butuh HTTPS, sudah otomatis di Vercel). Hitung jarak (haversine) ke titik outlet; jika > 150 m tampilkan peringatan tapi tetap boleh check-in, dan tandai di dashboard.
- Foto toko saat check-in (`<input type="file" accept="image/*" capture="environment">`), kompres di client (maks ~1280px, JPEG ~0.7), upload ke Supabase Storage bucket privat `visit-photos`.
- Admin bisa set titik outlet dari lokasi check-in pertama.
- `/master/user`

**Fase 3 — PWA & offline**
- Manifest + service worker, bisa di-install di HP
- Antrian offline (IndexedDB) untuk check-in/order, sinkron saat online lagi, dengan indikator "belum tersinkron"

**Fase 4 — Laporan**
- Export CSV/Excel kunjungan & order per periode
- Dashboard rentang tanggal (mingguan/bulanan), tren per sales

---

## 8. Seed data (contoh, untuk development)

```sql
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
```
Buat juga 1 user per role di Supabase Auth untuk testing, lalu assign `sales_id` outlet ke user sales. Jangan commit password; tulis langkahnya di README.

---

## 9. Git & deploy

1. `git init`, buat `.gitignore` (Next.js standar + `.env*.local`, `supabase/.temp`).
2. Buat repo GitHub (private), push branch `main`. Kerjakan fitur di branch, merge via PR.
3. Buat project Supabase (region Singapore, `ap-southeast-1`, paling dekat dengan Indonesia). Jalankan migration + seed.
4. Di Vercel: Import repo GitHub → framework Next.js → set env var:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY` (atau `..._PUBLISHABLE_KEY`, sesuai versi Supabase)
   - `SUPABASE_SERVICE_ROLE_KEY` (**hanya server**, jangan diberi prefix `NEXT_PUBLIC_`, dipakai untuk undang user di `/master/user`)
5. Di Supabase Auth → URL Configuration: tambahkan domain Vercel (production + preview `*.vercel.app`) ke Site URL / Redirect URLs.
6. Sediakan `.env.example` tanpa nilai rahasia.

---

## 10. Definition of done (Fase 1)

- [ ] Sales login → lihat rute hari ini sesuai hari & outlet yang di-assign
- [ ] Check-in → ambil order → check-out tersimpan; total di DB = hitungan server
- [ ] Tidak bisa check-in dua outlet sekaligus
- [ ] Check-out tanpa order wajib alasan
- [ ] Sales A tidak bisa melihat/mengubah kunjungan sales B (uji RLS)
- [ ] Supervisor lihat KPI yang angkanya cocok dengan data (tulis unit test untuk fungsi KPI)
- [ ] Admin bisa CRUD outlet & produk; sales tidak bisa
- [ ] Tampilan rapi di layar 360px dan desktop
- [ ] Ter-deploy di Vercel, login berfungsi di domain production

## 11. Cara kerja dengan owner

- Owner (Bagus) suka iterasi bertahap: selesaikan Fase 1 dulu, tunjukkan, baru lanjut.
- Komunikasi singkat dan to the point.
- Kalau ada keputusan yang mengubah skema atau biaya (misalnya plan berbayar), tanya dulu.

---

## 12. Opsional: bangun pakai Craft Anything

[Craft Anything](https://github.com/storytold/craft-anything) (open source, Rust, **early alpha**) menjalankan siklus Study → Build → Check: mempelajari tampilan target di berbagai lebar layar, menyuruh coding agent (Claude Code milik owner, dengan login owner sendiri) membangun versi baru, lalu membandingkan hasilnya dengan target dan memperbaikinya. Di sini target-nya adalah prototype kita sendiri, jadi mode **clean room** (default) sudah cukup. Tidak perlu `--deep`.

Catatan:
- Ini alpha dan bukan sandbox: agent jalan dengan hak akses user. Install dari halaman Releases resmi, cek checksum, dan jalankan di folder project saja.
- Craft Anything membandingkan **tampilan**. Aturan bisnis, RLS, dan hitungan server di dokumen ini tetap jadi acuan utama, dan wajib dicek pakai checklist bagian 10.
- Jangan arahkan ke aplikasi vendor lain (mis. SimpliDOTS): aplikasinya di balik login (tool ini memang tidak menembus login), dan meniru tampilan/brand produk orang lain bukan tujuan project ini.

### Langkah (di komputer owner)

```bash
# 1. Install (atau pakai installer dari halaman Releases)
git clone https://github.com/storytold/craft-anything && cd craft-anything
cargo install --path apps/craft-anything-cli     # butuh Rust >= 1.97
craft-anything-cli doctor                         # pastikan Claude Code terdeteksi & login

# 2. Serve prototype standalone sebagai target Study
cd ~/code/rutesales
npx --yes serve prototype -l 4173                 # buka http://localhost:4173/standalone.html

# 3. Rebuild ke folder repo (terminal lain)
craft-anything-cli rebuild http://localhost:4173/standalone.html \
  "Bangun ulang aplikasi ini sebagai Next.js + Supabase sesuai HANDOVER.md. Kerjakan Fase 1 saja. Tampilan harus sama: dark theme, palet Okabe-Ito, status selalu ikon + teks." \
  --project-folder ~/code/rutesales --existing edit --rounds 2
```

Kalau kombinasi flag di atas ditolak, cek `craft-anything-cli commands` / `--help` untuk versi yang terpasang (tool ini masih berubah cepat), lalu sesuaikan.

Alternatif tanpa desktop app: `craft-anything-cli setup` untuk menyambungkan tool-nya ke Claude Code sebagai MCP server, lalu dari Claude Code minta: *"Baca HANDOVER.md, pakai tools Craft Anything untuk Study prototype/standalone.html, lalu kerjakan Fase 1 dan jalankan Check terhadap localhost:3000."*

Halaman yang perlu dicek kemiripannya: `#rute`, panel kunjungan (klik Check-in), `#dashboard`, `#master`, masing-masing di lebar 390px dan 1280px. Hasil Check yang tidak cocok tapi disengaja (mis. halaman login baru, filter dashboard) cukup dicatat di README.

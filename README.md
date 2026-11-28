# RuteSales — Sales Force Automation

Web app SFA untuk distributor FMCG: sales melihat rute & mengambil order, supervisor memantau KPI tim, admin mengelola master data. Dibangun ulang dari `prototype/` sesuai [HANDOVER.md](HANDOVER.md), **Fase 1**.

Stack: Next.js 16 (App Router, TypeScript strict) · Supabase (Postgres, Auth, RLS) · Tailwind CSS 4 · Zod · pnpm.

## Multi-company: satu database per company

Setiap company punya **project Supabase sendiri**, jadi datanya terpisah fisik dan tidak mungkin tercampur.
Di halaman login, user mengisi **kode perusahaan** (mis. `loka`), email, dan password. App lalu memakai
database company itu untuk seluruh sesi.

- Daftar company ada di env `TENANTS` (`.env.local`, hanya server): kode, nama, URL, publishable key, dan (opsional) `secret`.
  `secret` = secret key project itu (`sb_secret_…`), dipakai `/master/user` untuk membuat user dan mengganti password
  (`src/lib/supabase/admin.ts`). Tanpa `secret`, halaman itu hanya bisa mengubah nama, role, dan status aktif.
  Di Vercel tandai variabel `TENANTS` sebagai **Sensitive**.
- Cookie sesi Supabase dinamai per company (`sb-<kode>-auth-token`), dan token hanya diterima kalau diterbitkan Auth milik company itu (klaim `iss`). Menukar cookie company akan langsung mengarahkan ke login.
- Outlet & produk hanya bisa dibaca user yang punya profil aktif di database company itu (migration `20261128100000`).
- Pesan error login sama untuk kode, email, dan password yang salah, supaya form tidak bisa dipakai menebak company.
- `pnpm check:isolation loka demo --domain-b demo.test` menguji semua hal di atas terhadap app yang sedang jalan.

### Menambah company baru (production)

1. Buat project Supabase baru untuk company itu (region Singapore). Plan Free hanya 2 project aktif; di atas itu tiap project ada biayanya.
2. `pnpm exec supabase login` (sekali), lalu terapkan migration. Tidak perlu password database:
   `pnpm exec supabase db push --remote=<ref>`
   Migration `20261128200000_explicit_grants` wajib ikut: project hosted baru tidak memberi role API akses tabel secara default
   (gejalanya: login selalu "Akun tidak aktif").
3. Atur Auth project itu: sign up mati, password minimal 8, Site URL = domain app, Redirect URLs = domain app + preview Vercel.
   Jangan `config push` dari `supabase/config.jsonc` repo (isinya setelan lokal). Tarik config project ke folder terpisah,
   ubah, lalu push: `supabase config pull --remote=<ref> --workdir <folder>` → edit → `supabase config push --remote=<ref> --workdir <folder>`.
   (Folder itu harus sudah berisi `supabase/config.jsonc`; salin dari repo dulu.)
4. Tambahkan entri `{"code","nama","url","key","secret"}` ke `TENANTS` di Vercel (env server, tanpa `NEXT_PUBLIC_`, Sensitive) dan redeploy.
   Ambil key-nya: `pnpm exec supabase projects api-keys --remote=<ref> --reveal` (publishable → `key`, secret → `secret`).
5. Buat admin pertama: Studio project itu → Authentication → Add user, lalu jalankan `update profiles set nama=…, role='admin' …` di SQL Editor.
6. Berikan kode perusahaan ke company itu.

Batasan: daftar company di env var cocok untuk puluhan company. Kalau sudah ratusan, pindahkan ke tabel di
satu project Supabase "control plane" (atau Vercel Edge Config); resolver di `src/lib/tenants.ts` tetap sama.

## Menjalankan lokal

Prasyarat: Node.js 22.18+ atau 24 (diuji di 24), pnpm 10, Docker Desktop yang sedang jalan.
Lokal memakai dua stack Supabase: `loka` (port 54321, seed Jember) dan `demo` (port 55321, seed Surabaya).

```bash
pnpm install

# 1. Supabase lokal company "loka" + migration + seed (menghapus isi database lokal)
pnpm db:start
pnpm db:reset

# 2. Supabase lokal company "demo": start, migration, seed
pnpm db:start:demo
pnpm exec supabase db push --yes --remote="postgresql://postgres:postgres@127.0.0.1:55322/postgres"
docker exec -i supabase_db_loka-sfa-demo psql -U postgres < supabase-demo/supabase/seed.sql

# 3. Env: lihat .env.example. Isi .env.local (TENANTS) dan .env.scripts.local (service key + TEST_USER_PASSWORD)
#    dari `pnpm exec supabase status` dan `pnpm exec supabase status --workdir supabase-demo`.

# 4. User test per company
pnpm users:create loka
pnpm users:create demo --domain demo.test

# 5. App
pnpm dev            # http://localhost:3000, login dengan kode perusahaan loka atau demo
```

Craft Anything hanya bisa membandingkan situs statis, jadi cek tampilan app ini dilakukan manual: jalankan `pnpm dev` (konfigurasi "app" di `.claude/launch.json`), login, lalu bandingkan `/rute`, `/kunjungan/…`, `/dashboard`, `/master/*` dengan prototype di 390px dan 1280px.

Supabase Studio lokal: http://127.0.0.1:54323 · Mailpit (email lokal): http://127.0.0.1:54324

### User test per role

`pnpm users:create <kode>` membuat user berikut (password = `TEST_USER_PASSWORD` di `.env.scripts.local`, tidak pernah di-commit). Aman dijalankan ulang. Company `loka` memakai domain `rutesales.test`; company `demo` memakai `--domain demo.test` (mis. `sales.a@demo.test`).

| Email | Role | Setelah login |
|---|---|---|
| `sales.a@rutesales.test` | sales (pegang semua outlet seed) | `/rute` |
| `sales.b@rutesales.test` | sales (tanpa outlet, untuk uji RLS) | `/rute` |
| `supervisor@rutesales.test` | supervisor | `/dashboard` |
| `admin@rutesales.test` | admin | `/dashboard`, `/master/outlet`, `/master/produk` |

Membuat user lain secara manual: Studio → Authentication → **Add user** (centang *Auto confirm*). Profil otomatis dibuat dengan role `sales`; untuk role lain jalankan di SQL Editor:

```sql
update profiles set nama = 'Nama Lengkap', role = 'supervisor' where id = (select id from auth.users where email = 'email@contoh.id');
```

Pendaftaran mandiri (sign up) dimatikan di `supabase/config.jsonc`; user hanya dibuat admin.

## Perintah

| Perintah | Isi |
|---|---|
| `pnpm dev` / `pnpm build` / `pnpm start` | Next.js |
| `pnpm lint` | ESLint (config Next.js + TypeScript) |
| `pnpm test` | Unit test fungsi KPI (`src/lib/kpi.test.ts`, `node --test`) |
| `pnpm check:db <kode> [--domain d]` | Uji aturan bisnis & RLS ke database satu company sebagai user test (butuh `users:create`) |
| `pnpm check:isolation loka demo --domain-b demo.test` | Uji pemisahan antar company (login silang, token replay, cookie ditukar, sesi bersamaan); butuh app jalan |
| `pnpm db:start:demo` | Stack Supabase lokal kedua (company demo) |
| `pnpm db:reset` | Ulang migration + seed |

## Struktur

```
supabase/migrations/   skema, RLS, trigger, RPC checkout_visit
supabase/seed.sql      produk & outlet contoh (bagian 8)
scripts/               create-test-users.mjs, check-rls.mjs
src/proxy.ts           refresh sesi Supabase + redirect ke /login
src/lib/               supabase client, auth/role, format WIB & Rupiah, KPI
src/app/login          login email + password
src/app/(app)/rute     rute hari ini, check-in, kunjungan luar rute
src/app/(app)/kunjungan/[id]  panel kunjungan: stepper order, check-out, batalkan
src/app/(app)/dashboard       KPI, per salesman, produk terlaris, log (refresh 30 dtk)
src/app/(app)/master   outlet & produk (admin)
```

## Keamanan data

- Semua tulis data lewat **Server Actions** dengan validasi **Zod**, lalu dicek lagi oleh **RLS** di semua tabel.
- Check-out (dengan/tanpa order) lewat satu fungsi Postgres `checkout_visit` dalam satu transaksi: harga & promo diambil dari tabel `products`, subtotal & total dihitung di database. Client hanya mengirim produk + qty.
- Client tidak punya hak `update` ke `visits` atau `insert` ke `visit_items`; insert `visits` hanya kolom `outlet_id, sales_id`. Tanggal kunjungan (WIB), jam check-in dan `luar_rute` diisi trigger database.
- Satu kunjungan aktif per sales (index unik) → pesan ramah saat check-in kedua.
- Outlet & produk tidak bisa dihapus (tidak ada policy delete); admin menonaktifkan (`aktif=false`).

## Status Fase 1 (bagian 10)

- [x] Sales login → rute hari ini sesuai hari (WIB) & outlet yang di-assign (dicek di browser untuk company loka & demo)
- [x] Check-in → order → check-out tersimpan; total di DB = hitungan server (`pnpm check:db` + dicoba lewat UI)
- [x] Tidak bisa check-in dua outlet sekaligus
- [x] Check-out tanpa order wajib alasan
- [x] Sales A tidak bisa melihat/mengubah kunjungan sales B (`pnpm check:db`)
- [x] KPI dashboard dengan unit test (`pnpm test`, angka sama dengan contoh prototype)
- [x] Admin CRUD outlet & produk; sales/supervisor tidak bisa
- [x] Layout mobile-first: dicek di 360, 390, 768 dan 1280px tanpa elemen yang melebar ke samping
- [x] Ter-deploy di Vercel (import repo GitHub, deploy otomatis dari `main`), login admin berfungsi di domain production dengan Supabase hosted company loka

## Status Fase 2 (validasi lapangan)

- [x] Geo-tag check-in: koordinat GPS dikirim saat check-in, jarak ke titik outlet dihitung database
  (`distance_m`, haversine). Lebih dari 150 m: peringatan di halaman kunjungan dan di daftar kunjungan
  dashboard, tetap boleh check-in. GPS ditolak / timeout: check-in tetap jalan, ditandai "Tanpa lokasi GPS".
- [x] Admin bisa set titik outlet dari check-in pertama yang punya GPS (Master → Outlet → Ubah).
- [x] Foto toko: setelah check-in, halaman kunjungan meminta foto (kamera belakang). Dikompres di HP
  (maks 1280 px, JPEG 0.7, maks 1 MB), disimpan di bucket privat `visit-photos` (`<sales>/<kunjungan>/<acak>.jpg`).
  Sales hanya bisa upload ke kunjungan aktifnya; supervisor/admin melihat lewat tautan "Foto" di dashboard.
- [x] Foto wajib sebelum check-out, dijaga database (trigger `visits_require_photo`), bukan hanya tampilan.
- [x] `/master/user`: admin membuat user (email + password awal, tanpa email undangan), mengubah nama, role,
  aktif, dan password. Admin tidak bisa menurunkan role atau menonaktifkan akunnya sendiri.

## Status Fase 3 (PWA & offline)

- [x] 3a. Bisa di-install di HP: `src/app/manifest.ts`, ikon dibuat kode (`src/lib/app-icon.tsx`, tanpa file gambar),
  service worker `public/sw.js` (hanya production). Cache hanya aset statis `/_next/static` dan halaman `/offline`;
  HTML berisi data user sengaja tidak di-cache. Tanpa koneksi, halaman yang dibuka menampilkan "Sedang offline".
  Diuji di Edge headless: SW aktif, server dimatikan → `/rute` menampilkan halaman offline dengan CSS dari cache.
- [x] 3b. Mode lapangan offline (`/lapangan`, halaman statis tanpa data user di HTML-nya):
  - Data rute, outlet, produk, dan kunjungan aktif disimpan di HP (IndexedDB) setiap halaman Rute dibuka online
    (`OfflineSnapshot`). Saat offline, membuka `/`, `/rute`, atau `/kunjungan/…` menampilkan halaman lapangan.
  - Check-in (GPS), foto (dikompres di HP), order / tanpa order, dan batal check-in masuk antrian (`src/lib/offline`).
  - Antrian dikirim berurutan ke `/api/sync` (URL tetap, aman setelah deploy) saat halaman dibuka, saat online lagi,
    saat app kembali ke depan, atau lewat tombol "Sinkronkan". Berhenti di kegagalan pertama. Kirim ulang aman (idempoten).
  - Jam dari HP dipakai kalau ≤ 24 jam lalu (≤ 5 menit ke depan); selain itu jam server + tanda "Jam HP tidak wajar".
  - Total order tetap dihitung server saat sinkron. Kalau beda dari perkiraan di HP, sales diberi catatan.
  - Langkah yang ditolak permanen (mis. outlet sudah nonaktif) ditampilkan dengan tombol "Buang data ini & lanjutkan".
  - Selama antrian belum kosong: check-in / check-out online dikunci dan logout ditahan. Logout menghapus data di HP.
  - Dashboard: "Dicatat offline, terkirim HH:MM" untuk kunjungan yang tersinkron > 5 menit setelah check-in.
  - **Tinjauan data bentrok** (`/tinjauan`, supervisor & admin): data offline untuk kunjungan yang sudah
    di-check-out / dihapus di server, atau batal offline untuk kunjungan yang sudah selesai, tidak dibuang diam-diam.
    Disimpan di `sync_reviews`, antrian sales tetap jalan. Peninjau memilih **Terapkan** (data HP dipakai, total
    dihitung ulang dengan harga terbaru) atau **Tolak** (data server tetap); keputusan dicatat dengan nama peninjau.
    Sales melihat statusnya di halaman Rute. Kiriman ulang yang isinya sama tidak dianggap bentrok.
  - Uji: `pnpm check:sync <kode>` (endpoint) dan uji ujung-ke-ujung di Edge headless (server dimatikan → kunjungan
    penuh offline → server hidup → tersinkron, jam check-in dari HP, total cocok).

## Status Fase 4 (laporan)

- [x] Dashboard per periode: **Harian / 7 hari / Bulanan** (berakhir di tanggal yang dipilih di header).
  KPI dihitung atas pasangan (hari, outlet), jadi compliance rentang = kunjungan terjadwal yang terlaksana.
  Data diambil per halaman 1000 baris (`src/lib/supabase/fetch-all.ts`); log kunjungan rentang panjang menampilkan 100 terbaru.
- [x] Tren: grafik penjualan per hari (tooltip per hari + "Lihat sebagai tabel") dan tren mini per salesman.
- [x] Export CSV (`/api/export`, supervisor & admin): **Kunjungan** dan **Order per produk** sesuai periode & filter.
  Format Excel Indonesia: pemisah `;`, desimal koma, UTF-8 BOM. Teks yang diawali `= + - @` dinetralkan
  (cegah rumus Excel dari nama outlet / catatan). Rentang maksimal 366 hari.
  ponytail: CSV saja, tanpa library .xlsx; Excel membukanya langsung.

## Desain

Tema terang dengan palet brand **Loka Global Pacific** (sama dengan lokaglobalpacific.com) dan font Montserrat; mockup acuan ada di Design canvas "RuteSales redesign terang". Ini mengganti aturan "dark theme saja" + Inter di HANDOVER bagian 6 atas permintaan owner.

- Token di `src/app/globals.css`: deep `#1A33B0`, primary `#2B50D8`, kuning `#F5B800`, teks `#0D1A3A`. Status Order/Tanpa order tetap hijau `#00785A` & oranye-merah `#B54A00` (Okabe-Ito versi gelap) dan selalu ikon + teks.
- **Rute (HP)**: header terang, kartu biru tua (cincin progres, order hari ini, strike rate), timeline outlet, navigasi bawah mengambang.
- **Kunjungan**: kepala biru tua + sheet terang; kartu produk dengan "+ Tambah" / stepper bulat; bar total menempel di bawah; "Tidak ada order?" bisa dibuka-tutup.
- **Dashboard**: bar biru tua seperti navbar Loka, kartu besar total penjualan, kartu KPI dengan bar progres, avatar inisial salesman.
- Animasi hanya CSS (kecuali hitung naik KPI) dan mati bila `prefers-reduced-motion`. Class custom di `@layer components`.

## Beda dengan prototype (disengaja)

- Halaman **/login** baru; banner "Mode demo lokal" dihapus.
- Menu per role: sales hanya "Rute saya"; supervisor "Dashboard"; admin "Dashboard" + "Master data". Ada tombol **Keluar**. Pemilih tanggal hanya muncul di Rute & Dashboard.
- Dashboard punya **filter sales & area** (bagian 4) dan refresh otomatis tiap 30 detik (belum Realtime).
- Master data dipecah jadi `/master/outlet` dan `/master/produk` (bagian 5): form di kiri, daftar di kanan. Form outlet ditambah kode, sales pemegang, lat/lng, status aktif. Tombol "Hapus" diganti **Ubah** + **Nonaktifkan/Aktifkan**.
- Check-in hanya untuk tanggal hari ini (WIB); tanggal lain hanya menampilkan status.
- Panel kunjungan dibuat dari token yang sama; tampilan aslinya di prototype tidak direkam.
- Belum ada (fase berikutnya): mode offline penuh (Fase 3b), export (Fase 4).

# RuteSales — Sales Force Automation

Web app SFA untuk distributor FMCG: sales melihat rute & mengambil order, supervisor memantau KPI tim, admin mengelola master data. Dibangun ulang dari `prototype/` sesuai [HANDOVER.md](HANDOVER.md), **Fase 1**.

Stack: Next.js 16 (App Router, TypeScript strict) · Supabase (Postgres, Auth, RLS) · Tailwind CSS 4 · Zod · pnpm.

## Menjalankan lokal

Prasyarat: Node.js 22.18+ atau 24 (diuji di 24), pnpm 10, Docker Desktop yang sedang jalan.

```bash
pnpm install

# 1. Supabase lokal (pertama kali mengunduh image Docker, agak lama)
pnpm exec supabase start

# 2. Env: salin contoh lalu isi kunci dari output `pnpm exec supabase status`
cp .env.example .env.local
#   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "Publishable key"
#   SUPABASE_SERVICE_ROLE_KEY            = "Secret key" (hanya server/script)
#   TEST_USER_PASSWORD                   = password pilihan Anda (min. 8 karakter)

# 3. Migration + seed (bagian 8) — menghapus isi database lokal
pnpm exec supabase db reset

# 4. User test per role + assign outlet ke Sales A
pnpm users:create

# 5. App
pnpm dev            # http://localhost:3000
```

Craft Anything hanya bisa membandingkan situs statis, jadi cek tampilan app ini dilakukan manual: jalankan `pnpm dev` (konfigurasi "app" di `.claude/launch.json`), login, lalu bandingkan `/rute`, `/kunjungan/…`, `/dashboard`, `/master/*` dengan prototype di 390px dan 1280px.

Supabase Studio lokal: http://127.0.0.1:54323 · Mailpit (email lokal): http://127.0.0.1:54324

### User test per role

`pnpm users:create` membuat user berikut (password = `TEST_USER_PASSWORD` di `.env.local`, tidak pernah di-commit). Aman dijalankan ulang.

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
| `pnpm check:db` | Uji aturan bisnis & RLS ke Supabase lokal sebagai user test (butuh `users:create`) |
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

- [ ] Sales login → rute hari ini sesuai hari (WIB) & outlet yang di-assign — kode & query siap, **belum dicoba di browser** (cek dengan `pnpm dev`)
- [x] Check-in → order → check-out tersimpan; total di DB = hitungan server (`pnpm check:db`, lewat API database; alur tombol di UI belum dicoba di browser)
- [x] Tidak bisa check-in dua outlet sekaligus
- [x] Check-out tanpa order wajib alasan
- [x] Sales A tidak bisa melihat/mengubah kunjungan sales B (`pnpm check:db`)
- [x] KPI dashboard dengan unit test (`pnpm test`, angka sama dengan contoh prototype)
- [x] Admin CRUD outlet & produk; sales/supervisor tidak bisa
- [ ] Layout mobile-first: 360px sampai desktop, tabel jadi kartu di bawah 600px — dibuat dari ukuran prototype, **belum dicek di browser**
- [ ] Deploy Vercel — **sengaja belum** (instruksi: Supabase lokal saja, tanpa cloud/Vercel)

## Desain

Desain sendiri di atas token prototype (dark theme, Okabe-Ito, Inter Tight + Inter, status ikon + teks, target sentuh 44px):

- **Rute**: kartu ringkasan (sapaan sesuai jam WIB, cincin progres SVG, total order) dan timeline vertikal: titik per outlet di garis putus-putus yang jadi garis hijau setelah outlet selesai; kunjungan aktif diberi glow biru.
- **Kunjungan**: bottom sheet di HP, panel tengah di desktop; bar total + "Simpan order & check-out" menempel di bawah layar.
- **HP < 600px (sales)**: navigasi bawah (Rute, Kunjungan aktif, Keluar); header atas ringkas.
- **Dashboard**: kartu KPI berikon dengan angka hitung naik, bar terlaris membulat, skeleton shimmer saat memuat.
- Animasi hanya CSS (kecuali hitung naik KPI) dan mati otomatis bila `prefers-reduced-motion`. Tanpa dependency baru; class custom ada di `@layer components` pada `globals.css`.

## Beda dengan prototype (disengaja)

- Halaman **/login** baru; banner "Mode demo lokal" dihapus.
- Menu per role: sales hanya "Rute saya"; supervisor "Dashboard"; admin "Dashboard" + "Master data". Ada tombol **Keluar**. Pemilih tanggal hanya muncul di Rute & Dashboard.
- Dashboard punya **filter sales & area** (bagian 4) dan refresh otomatis tiap 30 detik (belum Realtime).
- Master data dipecah jadi `/master/outlet` dan `/master/produk` (bagian 5): form di kiri, daftar di kanan. Form outlet ditambah kode, sales pemegang, lat/lng, status aktif. Tombol "Hapus" diganti **Ubah** + **Nonaktifkan/Aktifkan**.
- Check-in hanya untuk tanggal hari ini (WIB); tanggal lain hanya menampilkan status.
- Panel kunjungan dibuat dari token yang sama; tampilan aslinya di prototype tidak direkam.
- Belum ada (fase berikutnya): `/master/user`, geo-tag & foto toko (Fase 2), PWA/offline (Fase 3), export (Fase 4).

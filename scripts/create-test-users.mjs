// Buat 1 user test per role (+ sales kedua untuk uji RLS) di Supabase LOKAL,
// lalu assign semua outlet seed ke "Sales A".
// Jalankan: pnpm users:create  (membaca .env.local)
import { createClient } from '@supabase/supabase-js'

const url = process.env.NEXT_PUBLIC_SUPABASE_URL
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
const password = process.env.TEST_USER_PASSWORD
if (!url || !key || !password || password.length < 8) {
  console.error('Isi NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY dan TEST_USER_PASSWORD (min. 8) di .env.local')
  process.exit(1)
}

const users = [
  { email: 'sales.a@rutesales.test', nama: 'Sales A', role: 'sales' },
  { email: 'sales.b@rutesales.test', nama: 'Sales B', role: 'sales' },
  { email: 'supervisor@rutesales.test', nama: 'Supervisor', role: 'supervisor' },
  { email: 'admin@rutesales.test', nama: 'Admin', role: 'admin' },
]

const db = createClient(url, key, { auth: { persistSession: false } })
const { data: list, error: listErr } = await db.auth.admin.listUsers({ perPage: 1000 })
if (listErr) throw listErr

const ids = {}
for (const u of users) {
  const found = list.users.find((x) => x.email === u.email)
  if (found) {
    ids[u.email] = found.id
    console.log(`ada:    ${u.email}`)
  } else {
    const { data, error } = await db.auth.admin.createUser({ email: u.email, password, email_confirm: true })
    if (error) throw error
    ids[u.email] = data.user.id
    console.log(`dibuat: ${u.email} (${u.role})`)
  }
  // Profil dibuat trigger dengan role default 'sales'; set nama & role di sini (service role).
  const { error } = await db.from('profiles').update({ nama: u.nama, role: u.role, aktif: true }).eq('id', ids[u.email])
  if (error) throw error
}

const { error } = await db.from('outlets').update({ sales_id: ids['sales.a@rutesales.test'] }).is('sales_id', null)
if (error) throw error
console.log('Outlet tanpa sales di-assign ke Sales A. Password ada di TEST_USER_PASSWORD (.env.local).')

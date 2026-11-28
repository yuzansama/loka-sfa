// Buat 1 user test per role (+ sales kedua untuk uji RLS) di Supabase LOKAL,
// lalu assign semua outlet seed ke "Sales A".
// Jalankan: pnpm users:create <kode-company> [--domain demo.test]
import { createClient } from '@supabase/supabase-js'
import { emailDomain, loadTenant } from './_tenant.mjs'

const tenant = loadTenant()
const url = tenant.url
const key = tenant.service
const password = process.env.TEST_USER_PASSWORD
if (!key || !password || password.length < 8) {
  console.error(`Isi ${tenant.serviceEnv} dan TEST_USER_PASSWORD (min. 8) di .env.scripts.local`)
  process.exit(1)
}

const d = emailDomain()
const users = [
  { email: `sales.a@${d}`, nama: 'Sales A', role: 'sales' },
  { email: `sales.b@${d}`, nama: 'Sales B', role: 'sales' },
  { email: `supervisor@${d}`, nama: 'Supervisor', role: 'supervisor' },
  { email: `admin@${d}`, nama: 'Admin', role: 'admin' },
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

const { error } = await db.from('outlets').update({ sales_id: ids[`sales.a@${d}`] }).is('sales_id', null)
if (error) throw error
console.log(`[${tenant.code}] Outlet tanpa sales di-assign ke Sales A. Password ada di TEST_USER_PASSWORD (.env.scripts.local).`)

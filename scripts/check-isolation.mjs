// Uji bahwa dua company benar-benar terpisah. Jalankan: pnpm check:isolation <kodeA> <kodeB> [--domain-b demo.test]
// Butuh: kedua company sudah `pnpm users:create`, dan app jalan di APP_URL (default http://localhost:3000).
import assert from 'node:assert/strict'
import { createServerClient } from '@supabase/ssr'

const tenants = JSON.parse(process.env.TENANTS ?? '[]')
const [codeA, codeB] = process.argv.slice(2, 4)
const A = tenants.find((t) => t.code === codeA)
const B = tenants.find((t) => t.code === codeB)
if (!A || !B || A === B) {
  console.error('Pakai: pnpm check:isolation <kodeA> <kodeB> [--domain-b demo.test]')
  process.exit(1)
}
const i = process.argv.indexOf('--domain-b')
const userA = 'sales.a@rutesales.test'
const userB = `sales.a@${i > 0 ? process.argv[i + 1] : 'demo.test'}`
const password = process.env.TEST_USER_PASSWORD
const app = process.env.APP_URL ?? 'http://localhost:3000'

/** Login seperti app (@supabase/ssr, nama cookie per company) dan kembalikan cookie sesinya. */
async function login(tenant, email) {
  const jar = new Map()
  const c = createServerClient(tenant.url, tenant.key, {
    cookieOptions: { name: `sb-${tenant.code}-auth-token` },
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (list) => list.forEach(({ name, value }) => (value ? jar.set(name, value) : jar.delete(name))),
    },
  })
  const { error } = await c.auth.signInWithPassword({ email, password })
  return { c, jar, error }
}
const outlets = async (c) => (await c.from('outlets').select('kode, nama').order('kode')).data ?? []
const page = (cookies) =>
  fetch(`${app}/rute`, {
    redirect: 'manual',
    headers: { cookie: [...cookies].map(([n, v]) => `${n}=${v}`).join('; ') },
  })

let ok = 0
const step = async (name, fn) => {
  await fn()
  ok++
  console.log(`✓ ${name}`)
}

const a = await login(A, userA)
const b = await login(B, userB)
assert.ifError(a.error)
assert.ifError(b.error)
const outletsA = await outlets(a.c)
const outletsB = await outlets(b.c)
// Halaman rute hanya boleh memuat nama outlet company-nya sendiri.
const onlyOwn = (html, own, other) => own.some((o) => html.includes(o.nama)) && !other.some((o) => html.includes(o.nama))

await step(`${A.code} dan ${B.code} punya data outlet yang berbeda`, () => {
  assert.ok(outletsA.length && outletsB.length)
  const kodeB = outletsB.map((o) => o.kode)
  assert.equal(outletsA.filter((o) => kodeB.includes(o.kode)).length, 0)
})
await step(`akun ${A.code} tidak bisa login dengan kode ${B.code}`, async () => {
  assert.ok((await login(B, userA)).error)
})
await step(`akun ${B.code} tidak bisa login dengan kode ${A.code}`, async () => {
  assert.ok((await login(A, userB)).error)
})
await step(`token ${A.code} dipakai langsung ke API ${B.code} → tidak dapat data apa pun`, async () => {
  const token = (await a.c.auth.getSession()).data.session.access_token
  for (const table of ['outlets', 'products', 'visits', 'profiles']) {
    const r = await fetch(`${B.url}/rest/v1/${table}?select=*`, { headers: { apikey: B.key, Authorization: `Bearer ${token}` } })
    const rows = r.ok ? await r.json() : []
    assert.equal(rows.length, 0, `${table}: ${rows.length} baris bocor`)
  }
  // Storage foto: taruh satu objek di bucket B (service key B), lalu token A tidak boleh melihat / mengunduhnya.
  const serviceB = process.env[`SERVICE_ROLE_KEY_${B.code.toUpperCase()}`]
  assert.ok(serviceB, `SERVICE_ROLE_KEY_${B.code.toUpperCase()} belum diisi di .env.scripts.local`)
  const objPath = `isolasi/uji/${Date.now()}.jpg`
  const objUrl = `${B.url}/storage/v1/object/visit-photos/${objPath}`
  const put = await fetch(objUrl, {
    method: 'POST',
    headers: { apikey: serviceB, Authorization: `Bearer ${serviceB}`, 'content-type': 'image/jpeg' },
    body: Uint8Array.from([0xff, 0xd8, 0xff, 0xd9]),
  })
  assert.ok(put.ok, `upload objek uji ke ${B.code} gagal: ${put.status}`)
  try {
    const list = await fetch(`${B.url}/storage/v1/object/list/visit-photos`, {
      method: 'POST',
      headers: { apikey: B.key, Authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ prefix: 'isolasi/uji', limit: 100 }),
    })
    const objs = list.ok ? await list.json() : []
    assert.equal(objs.length, 0, `storage: ${objs.length} objek bocor`)
    const get = await fetch(`${B.url}/storage/v1/object/authenticated/visit-photos/${objPath}`, {
      headers: { apikey: B.key, Authorization: `Bearer ${token}` },
    })
    assert.ok(!get.ok, 'storage: foto company lain bisa diunduh')
  } finally {
    await fetch(`${B.url}/storage/v1/object/visit-photos`, {
      method: 'DELETE',
      headers: { apikey: serviceB, Authorization: `Bearer ${serviceB}`, 'content-type': 'application/json' },
      body: JSON.stringify({ prefixes: [objPath] }),
    })
  }
})
await step(`app: sesi ${A.code} + cookie company ${A.code} → halaman rute terbuka`, async () => {
  const r = await page(new Map([...a.jar, ['rs_company', A.code]]))
  assert.equal(r.status, 200)
  const html = await r.text()
  assert.ok(onlyOwn(html, outletsA, outletsB), 'rute A hanya berisi outlet A')
})
await step(`app: sesi ${A.code} tapi cookie company ditukar ke ${B.code} → dilempar ke login`, async () => {
  // Isi cookie sesi A dipindah ke nama cookie B: token A tidak diterbitkan Auth B (klaim iss) → ditolak.
  const swapped = new Map([...a.jar].map(([n, v]) => [n.replace(`sb-${A.code}-`, `sb-${B.code}-`), v]))
  swapped.set('rs_company', B.code)
  const r = await page(swapped)
  assert.equal(r.status, 307)
  assert.match(r.headers.get('location') ?? '', /\/login$/)
})
await step(`app: dua sesi company berjalan bersamaan tanpa tercampur`, async () => {
  const [ra, rb] = await Promise.all([
    page(new Map([...a.jar, ['rs_company', A.code]])),
    page(new Map([...b.jar, ['rs_company', B.code]])),
  ])
  const [ha, hb] = await Promise.all([ra.text(), rb.text()])
  assert.ok(onlyOwn(ha, outletsA, outletsB), 'halaman A berisi outlet B')
  assert.ok(onlyOwn(hb, outletsB, outletsA), 'halaman B berisi outlet A')
})

console.log(`\n${ok} pengujian isolasi lolos (${A.code} ↔ ${B.code}).`)

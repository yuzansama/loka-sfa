// Uji endpoint sinkron offline (/api/sync) lewat HTTP, dengan sesi sales seperti app.
// Jalankan: pnpm check:sync <kode-company> [--domain demo.test]   (app harus jalan di APP_URL, default http://localhost:3000)
// Data uji dibersihkan di akhir.
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'
import { createServerClient } from '@supabase/ssr'
import { emailDomain, loadTenant } from './_tenant.mjs'

const tenant = loadTenant()
const app = process.env.APP_URL ?? 'http://localhost:3000'
const password = process.env.TEST_USER_PASSWORD
const admin = createClient(tenant.url, tenant.service, { auth: { persistSession: false } })
const d = emailDomain()

async function session(email) {
  const jar = new Map()
  const c = createServerClient(tenant.url, tenant.key, {
    cookieOptions: { name: `sb-${tenant.code}-auth-token` },
    cookies: {
      getAll: () => [...jar].map(([name, value]) => ({ name, value })),
      setAll: (list) => list.forEach(({ name, value }) => (value ? jar.set(name, value) : jar.delete(name))),
    },
  })
  const { data, error } = await c.auth.signInWithPassword({ email, password })
  if (error) throw new Error(`login ${email}: ${error.message}`)
  jar.set('rs_company', tenant.code)
  return { id: data.user.id, cookie: () => [...jar].map(([n, v]) => `${n}=${v}`).join('; ') }
}

const A = await session(`sales.a@${d}`)
/** POST satu langkah antrian; kembalikan { status, json } (json null kalau bukan JSON, mis. redirect login). */
async function sync(body, who = A) {
  const isForm = body instanceof FormData
  const r = await fetch(`${app}/api/sync`, {
    method: 'POST',
    headers: { cookie: who ? who.cookie() : '', ...(isForm ? {} : { 'content-type': 'application/json' }) },
    body: isForm ? body : JSON.stringify(body),
  })
  const json = (r.headers.get('content-type') ?? '').includes('application/json') ? await r.json() : null
  return { status: r.status, json }
}
const base = (visit_id) => ({ user_id: A.id, company: tenant.code, visit_id })
const ago = (min) => new Date(Date.now() - min * 60000).toISOString()

const { data: outlets } = await admin.from('outlets').select('id').eq('sales_id', A.id).eq('aktif', true).limit(2)
const { data: products } = await admin.from('products').select('id, harga, promo_pct').eq('aktif', true).limit(1)
const open = await admin.from('visits').select('id').eq('sales_id', A.id).is('check_out', null)
assert.equal(open.data.length, 0, 'Sales A masih punya kunjungan terbuka; selesaikan dulu')
const created = []
const photos = []
let ok = 0
const step = async (name, fn) => {
  await fn()
  ok++
  console.log(`✓ ${name}`)
}

try {
  const v1 = crypto.randomUUID()
  created.push(v1)
  const t1 = ago(120)

  await step('check-in offline: jam & tanggal dari HP, kirim ulang tidak membuat data ganda', async () => {
    const body = { op: 'checkin', ...base(v1), outlet_id: outlets[0].id, check_in: t1, lat: -8.17, lng: 113.7 }
    assert.deepEqual((await sync(body)).json, { ok: true })
    assert.deepEqual((await sync(body)).json, { ok: true })
    const { data } = await admin.from('visits').select('check_in, tanggal, jam_dikoreksi').eq('id', v1)
    assert.equal(data.length, 1)
    assert.equal(new Date(data[0].check_in).toISOString(), t1)
    assert.equal(data[0].jam_dikoreksi, false)
    assert.equal(data[0].tanggal, new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date(t1)))
  })

  await step('check-in lain saat masih ada kunjungan aktif → conflict (antrian berhenti, data tidak hilang)', async () => {
    const r = await sync({ op: 'checkin', ...base(crypto.randomUUID()), outlet_id: outlets[1]?.id ?? outlets[0].id, check_in: ago(60) })
    assert.equal(r.json?.ok, false)
    assert.equal(r.json?.code, 'conflict')
  })

  await step('check-out sebelum foto ditolak (rejected), foto lalu bisa dikirim ulang', async () => {
    const r = await sync({ op: 'checkout', ...base(v1), hasil: 'tidak', alasan: 'Toko tutup', check_out: ago(100) })
    assert.equal(r.json?.code, 'rejected')
    for (let i = 0; i < 2; i++) {
      const fd = new FormData()
      for (const [k, v] of Object.entries({ op: 'photo', ...base(v1) })) fd.set(k, v)
      fd.set('foto', new File([Uint8Array.from([0xff, 0xd8, 0xff, 0xd9])], 'toko.jpg', { type: 'image/jpeg' }))
      assert.deepEqual((await sync(fd)).json, { ok: true })
    }
    const { data } = await admin.from('visits').select('foto_path').eq('id', v1).single()
    assert.ok(data.foto_path)
    const { data: objs } = await admin.storage.from('visit-photos').list(`${A.id}/${v1}`)
    photos.push(...objs.map((o) => `${A.id}/${v1}/${o.name}`))
  })

  await step('check-out offline: jam dari HP, total dihitung server, kirim ulang aman', async () => {
    const t2 = ago(100)
    const p = products[0]
    const body = { op: 'checkout', ...base(v1), hasil: 'order', items: [{ product_id: p.id, qty: 2 }], check_out: t2 }
    const expected = Math.round(2 * Number(p.harga) * (1 - Number(p.promo_pct) / 100) * 100) / 100
    assert.deepEqual((await sync(body)).json, { ok: true, total: expected })
    assert.deepEqual((await sync(body)).json, { ok: true, total: expected })
    const { data } = await admin.from('visits').select('check_out, total, visit_items(id)').eq('id', v1).single()
    assert.equal(new Date(data.check_out).toISOString(), t2)
    assert.equal(data.visit_items.length, 1)
  })

  await step('jam HP tidak wajar (3 hari lalu) → pakai jam server, ditandai jam_dikoreksi; batal bisa dikirim ulang', async () => {
    const v2 = crypto.randomUUID()
    created.push(v2)
    assert.deepEqual((await sync({ op: 'checkin', ...base(v2), outlet_id: outlets[0].id, check_in: ago(3 * 24 * 60) })).json, { ok: true })
    const { data } = await admin.from('visits').select('check_in, jam_dikoreksi').eq('id', v2).single()
    assert.equal(data.jam_dikoreksi, true)
    assert.ok(Date.now() - new Date(data.check_in).getTime() < 60000)
    assert.deepEqual((await sync({ op: 'cancel', ...base(v2) })).json, { ok: true })
    assert.deepEqual((await sync({ op: 'cancel', ...base(v2) })).json, { ok: true })
  })

  await step('check-out lebih awal dari check-in dipotong ke jam check-in', async () => {
    const v3 = crypto.randomUUID()
    created.push(v3)
    const tIn = ago(30)
    assert.deepEqual((await sync({ op: 'checkin', ...base(v3), outlet_id: outlets[0].id, check_in: tIn })).json, { ok: true })
    const fd = new FormData()
    for (const [k, v] of Object.entries({ op: 'photo', ...base(v3) })) fd.set(k, v)
    fd.set('foto', new File([Uint8Array.from([0xff, 0xd8, 0xff, 0xd9])], 'toko.jpg', { type: 'image/jpeg' }))
    assert.deepEqual((await sync(fd)).json, { ok: true })
    const { data: objs } = await admin.storage.from('visit-photos').list(`${A.id}/${v3}`)
    photos.push(...objs.map((o) => `${A.id}/${v3}/${o.name}`))
    assert.deepEqual((await sync({ op: 'checkout', ...base(v3), hasil: 'tidak', alasan: 'Toko tutup', check_out: ago(45) })).json, { ok: true, total: 0 })
    const { data } = await admin.from('visits').select('check_in, check_out').eq('id', v3).single()
    assert.equal(data.check_out, data.check_in)
  })

  await step('data milik akun lain ditolak; tanpa sesi tidak pernah dianggap berhasil', async () => {
    const r = await sync({ op: 'cancel', user_id: crypto.randomUUID(), company: tenant.code, visit_id: crypto.randomUUID() })
    assert.equal(r.json?.code, 'mismatch')
    const anon = await sync({ op: 'cancel', ...base(crypto.randomUUID()) }, null)
    assert.notEqual(anon.json?.ok, true)
  })

  console.log(`\n${ok} pengujian sinkron lolos.`)
} finally {
  if (photos.length) await admin.storage.from('visit-photos').remove(photos)
  await admin.from('visits').delete().in('id', created)
}

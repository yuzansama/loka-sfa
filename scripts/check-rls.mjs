// Uji aturan bisnis & RLS di Supabase LOKAL (HANDOVER.md bagian 10), lewat API
// yang sama dengan app, login sebagai user test. Jalankan: pnpm check:db <kode-company> [--domain demo.test]
// Butuh: `pnpm users:create` sudah dijalankan untuk company itu. Data uji dibersihkan di akhir.
import assert from 'node:assert/strict'
import { createClient } from '@supabase/supabase-js'
import { emailDomain, loadTenant } from './_tenant.mjs'

const tenant = loadTenant()
const url = tenant.url
const anon = tenant.key
const service = tenant.service
const password = process.env.TEST_USER_PASSWORD
const opts = { auth: { persistSession: false } }

async function as(email) {
  const c = createClient(url, anon, opts)
  const { data, error } = await c.auth.signInWithPassword({ email, password })
  if (error) throw new Error(`login ${email}: ${error.message}`)
  return { c, id: data.user.id }
}

const admin = createClient(url, service, opts)
const d = emailDomain()
const A = await as(`sales.a@${d}`)
const B = await as(`sales.b@${d}`)
const SPV = await as(`supervisor@${d}`)
const ADM = await as(`admin@${d}`)
const created = []
const photos = []
let ok = 0
const step = async (name, fn) => {
  await fn()
  ok++
  console.log(`✓ ${name}`)
}

// Uji butuh sales A tanpa kunjungan terbuka (constraint one_active_visit_per_sales).
// Kunjungan terbuka milik orang lain bukan data uji, jadi tidak disentuh: berhenti dengan pesan jelas.
const { data: open } = await admin.from('visits').select('id, outlets(nama)').eq('sales_id', A.id).is('check_out', null)
if (open?.length) {
  console.error(
    `Sales A (sales.a@${d}) masih punya kunjungan terbuka di ${open.map((v) => v.outlets?.nama ?? v.id).join(', ')}.\n` +
      'Check-out atau batalkan dulu di app (halaman kunjungan), lalu jalankan ulang.',
  )
  process.exit(1)
}

try {
  const { data: outlets } = await A.c.from('outlets').select('id, kode').order('kode')
  const { data: products } = await A.c.from('products').select('id, sku, harga, promo_pct')
  const [o1, o2] = outlets
  const mn = products.find((p) => p.sku === 'MN-001') // 115000, promo 5%
  const my = products.find((p) => p.sku === 'MY-1L') // 228000, promo 3%

  let v1
  await step('check-in: tanggal & jam diisi server', async () => {
    const { data, error } = await A.c
      .from('visits')
      .insert({ outlet_id: o1.id, sales_id: A.id })
      .select('id, tanggal, check_out')
      .single()
    assert.ifError(error)
    const wib = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date())
    assert.equal(data.tanggal, wib)
    v1 = data.id
    created.push(v1)
  })

  await step('tidak bisa check-in dua outlet sekaligus', async () => {
    const { error } = await A.c.from('visits').insert({ outlet_id: o2.id, sales_id: A.id })
    assert.equal(error?.code, '23505')
  })

  await step('client tidak bisa mengisi total / check_out langsung', async () => {
    const { error } = await A.c.from('visits').update({ total: 1, check_out: new Date().toISOString() }).eq('id', v1)
    assert.ok(error, 'update langsung harus ditolak')
    const { error: e2 } = await A.c.from('visit_items').insert({ visit_id: v1, product_id: mn.id, nama_snapshot: 'x', harga_snapshot: 1, qty: 1, subtotal: 1 })
    assert.ok(e2, 'insert visit_items langsung harus ditolak')
  })

  await step('sales B tidak bisa melihat / checkout / hapus kunjungan sales A', async () => {
    const { data } = await B.c.from('visits').select('id').eq('id', v1)
    assert.equal(data.length, 0)
    const { error } = await B.c.rpc('checkout_visit', { p_visit_id: v1, p_hasil: 'tidak', p_alasan: 'Toko tutup' })
    assert.ok(error)
    const { data: del } = await B.c.from('visits').delete().eq('id', v1).select('id')
    assert.equal(del.length, 0)
    const { error: e2 } = await B.c.from('visits').insert({ outlet_id: o1.id, sales_id: A.id })
    assert.ok(e2, 'B tidak boleh check-in atas nama A')
  })

  await step('check-out tanpa foto toko ditolak', async () => {
    const { error } = await A.c.rpc('checkout_visit', { p_visit_id: v1, p_hasil: 'tidak', p_alasan: 'Toko tutup' })
    assert.match(error?.message ?? '', /foto toko wajib/i)
  })

  await step('foto toko: hanya ke kunjungan aktif sendiri; supervisor bisa lihat, sales lain tidak', async () => {
    const jpg = new Blob([Uint8Array.from([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' })
    const bucket = (c) => c.storage.from('visit-photos')
    const path = `${A.id}/${v1}/uji-${Date.now()}.jpg`
    photos.push(path)
    const up = await bucket(A.c).upload(path, jpg, { contentType: 'image/jpeg' })
    assert.ifError(up.error)
    const { error: e1 } = await A.c.rpc('set_visit_photo', { p_visit_id: v1, p_path: path })
    assert.ifError(e1)
    const { data: v } = await A.c.from('visits').select('foto_path').eq('id', v1).single()
    assert.equal(v.foto_path, path)

    const intruder = `${A.id}/${v1}/b-${Date.now()}.jpg`
    const { error: e2 } = await bucket(B.c).upload(intruder, jpg, { contentType: 'image/jpeg' })
    assert.ok(e2, 'sales B tidak boleh upload ke folder sales A')
    const { error: e3 } = await bucket(B.c).download(path)
    assert.ok(e3, 'sales B tidak boleh melihat foto sales A')
    const { error: e4 } = await bucket(SPV.c).download(path)
    assert.ifError(e4)
    const { error: e5 } = await B.c.rpc('set_visit_photo', { p_visit_id: v1, p_path: path })
    assert.ok(e5, 'sales B tidak boleh menautkan foto ke kunjungan A')
    const { error: e6 } = await A.c.rpc('set_visit_photo', { p_visit_id: v1, p_path: `${A.id}/${v1}/tidak-ada.jpg` })
    assert.ok(e6, 'path yang tidak ada di storage harus ditolak')
  })

  await step('check-out tanpa order wajib alasan', async () => {
    const { error } = await A.c.rpc('checkout_visit', { p_visit_id: v1, p_hasil: 'tidak' })
    assert.match(error?.message ?? '', /alasan/i)
  })

  await step('order kosong ditolak', async () => {
    const { error } = await A.c.rpc('checkout_visit', { p_visit_id: v1, p_hasil: 'order', p_items: [] })
    assert.match(error?.message ?? '', /kosong/i)
  })

  await step('check-out dengan order: total = hitungan server', async () => {
    const { data: total, error } = await A.c.rpc('checkout_visit', {
      p_visit_id: v1,
      p_hasil: 'order',
      p_items: [
        { product_id: mn.id, qty: 3 },
        { product_id: my.id, qty: 2 },
      ],
      p_catatan: 'uji',
    })
    assert.ifError(error)
    const expected = 3 * 115000 * 0.95 + 2 * 228000 * 0.97
    assert.equal(Number(total), expected)
    const { data: v } = await A.c.from('visits').select('total, hasil, check_out, visit_items(subtotal)').eq('id', v1).single()
    assert.equal(Number(v.total), expected)
    assert.equal(v.hasil, 'order')
    assert.ok(v.check_out)
    assert.equal(v.visit_items.reduce((s, i) => s + Number(i.subtotal), 0), expected)
  })

  await step('kunjungan selesai tidak bisa di-checkout ulang / dibatalkan', async () => {
    const { error } = await A.c.rpc('checkout_visit', { p_visit_id: v1, p_hasil: 'tidak', p_alasan: 'Toko tutup' })
    assert.match(error?.message ?? '', /sudah check-out/i)
    const { data } = await A.c.from('visits').delete().eq('id', v1).select('id')
    assert.equal(data.length, 0)
  })

  await step('batalkan check-in aktif oleh pemilik', async () => {
    const { data, error } = await A.c.from('visits').insert({ outlet_id: o2.id, sales_id: A.id }).select('id').single()
    assert.ifError(error)
    const { data: del } = await A.c.from('visits').delete().eq('id', data.id).select('id')
    assert.equal(del.length, 1)
  })

  await step('geo-tag: jarak ke outlet dihitung database; client tidak bisa mengisi jarak', async () => {
    const { data: before } = await admin.from('outlets').select('lat, lng').eq('id', o2.id).single()
    await admin.from('outlets').update({ lat: -8.17, lng: 113.7 }).eq('id', o2.id)
    try {
      const checkIn = async (extra) => {
        const { data, error } = await A.c
          .from('visits')
          .insert({ outlet_id: o2.id, sales_id: A.id, ...extra })
          .select('id, jarak_m, check_in_lat')
          .single()
        if (data) await A.c.from('visits').delete().eq('id', data.id)
        return { data, error }
      }
      const near = await checkIn({ check_in_lat: -8.1704, check_in_lng: 113.7 }) // ±44 m ke utara
      assert.ifError(near.error)
      assert.ok(near.data.jarak_m >= 40 && near.data.jarak_m <= 50, `dekat: ${near.data.jarak_m} m`)
      const far = await checkIn({ check_in_lat: -8.18, check_in_lng: 113.7 }) // ±1,1 km
      assert.ok(far.data.jarak_m > 1000 && far.data.jarak_m < 1200, `jauh: ${far.data.jarak_m} m`)
      const noGps = await checkIn({})
      assert.equal(noGps.data.check_in_lat, null)
      assert.equal(noGps.data.jarak_m, null)
      const spoof = await checkIn({ check_in_lat: -8.18, check_in_lng: 113.7, jarak_m: 1 })
      assert.ok(spoof.error, 'jarak_m dari client harus ditolak')
      const half = await checkIn({ check_in_lat: -8.18 })
      assert.ok(half.error, 'lat tanpa lng harus ditolak')
    } finally {
      await admin.from('outlets').update(before).eq('id', o2.id)
    }
  })

  await step('supervisor melihat semua kunjungan, tidak bisa ubah master', async () => {
    const { data } = await SPV.c.from('visits').select('id').eq('id', v1)
    assert.equal(data.length, 1)
    const { data: upd } = await SPV.c.from('products').update({ harga: 1 }).eq('id', mn.id).select('id')
    assert.equal(upd.length, 0)
  })

  await step('sales tidak bisa CRUD outlet & produk', async () => {
    const { error } = await A.c.from('outlets').insert({ nama: 'X', area: 'Y' })
    assert.ok(error)
    const { data } = await A.c.from('products').update({ harga: 1 }).eq('id', mn.id).select('id')
    assert.equal(data.length, 0)
    const { data: prof } = await A.c.from('profiles').select('id')
    assert.deepEqual(prof.map((p) => p.id), [A.id])
  })

  await step('admin bisa tambah, ubah & nonaktifkan produk; tidak bisa hapus permanen', async () => {
    const { data: p, error } = await ADM.c.from('products').insert({ sku: 'TEST-RLS', nama: 'Uji', harga: 1000 }).select('id').single()
    assert.ifError(error)
    const { data: upd } = await ADM.c.from('products').update({ harga: 2000, aktif: false }).eq('id', p.id).select('harga, aktif').single()
    assert.equal(Number(upd.harga), 2000)
    assert.equal(upd.aktif, false)
    const { data: hidden } = await A.c.from('products').select('id').eq('id', p.id)
    assert.equal(hidden.length, 0, 'produk nonaktif tidak terlihat sales')
    const { data: del } = await ADM.c.from('products').delete().eq('id', p.id).select('id')
    assert.equal(del.length, 0)
    await admin.from('products').delete().eq('id', p.id)
  })

  // Pengajuan toko baru oleh sales: status dipaksa 'diajukan', butuh foto milik sendiri + GPS akurat.
  const jpg = Buffer.from('/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=', 'base64')
  const reqPhoto = `${A.id}/test-rls-${Date.now()}.jpg`
  const reqArgs = (over = {}) => ({
    p_id: crypto.randomUUID(), p_nama: 'Toko Uji RLS', p_tipe: 'Warung', p_area: 'Uji', p_alamat: null,
    p_lat: -8.17, p_lng: 113.7, p_akurasi: 12, p_foto: reqPhoto, ...over,
  })
  let reqId
  await step('sales mengajukan toko baru: foto & GPS wajib, status diajukan', async () => {
    const { error: upErr } = await A.c.storage.from('outlet-photos').upload(reqPhoto, jpg, { contentType: 'image/jpeg' })
    assert.ifError(upErr)
    const { error: noFoto } = await A.c.rpc('ajukan_outlet', reqArgs({ p_foto: `${A.id}/tidak-ada.jpg` }))
    assert.equal(noFoto?.code, 'P0002')
    const { error: kabur } = await A.c.rpc('ajukan_outlet', reqArgs({ p_akurasi: 80 }))
    assert.equal(kabur?.code, 'P0001')
    const { error: tanpaIzin } = await A.c.rpc('ajukan_outlet', reqArgs({ p_pemilik_hp: '0812' }))
    assert.equal(tanpaIzin?.code, 'P0001', 'data pemilik tanpa persetujuan ditolak')
    const { error: bukanSales } = await SPV.c.rpc('ajukan_outlet', reqArgs())
    assert.equal(bukanSales?.code, 'P0001')
    const { data, error } = await A.c.rpc('ajukan_outlet', reqArgs())
    assert.ifError(error)
    reqId = data
    const { data: row } = await admin.from('outlets').select('status, aktif, sales_id, diajukan_oleh').eq('id', reqId).single()
    assert.deepEqual(row, { status: 'diajukan', aktif: false, sales_id: null, diajukan_oleh: A.id })
  })

  await step('pengajuan hanya terlihat oleh pengaju & peninjau, tidak masuk rute', async () => {
    const { data: own } = await A.c.from('outlets').select('id').eq('id', reqId)
    assert.equal(own.length, 1)
    const { data: other } = await B.c.from('outlets').select('id').eq('id', reqId)
    assert.equal(other.length, 0)
    const { data: route } = await A.c.from('outlets').select('id').eq('aktif', true).eq('id', reqId)
    assert.equal(route.length, 0)
    const { data: upd } = await A.c.from('outlets').update({ status: 'aktif', aktif: true }).eq('id', reqId).select('id')
    assert.equal(upd.length, 0, 'sales tidak bisa menyetujui sendiri')
  })

  await step('supervisor menyetujui: toko aktif, sales & jadwal terisi', async () => {
    const { error: salah } = await A.c.rpc('tinjau_outlet', { p_id: reqId, p_setujui: true, p_sales_id: A.id })
    assert.equal(salah?.code, 'P0001', 'sales tidak bisa meninjau')
    const { error: tolakKosong } = await SPV.c.rpc('tinjau_outlet', { p_id: reqId, p_setujui: false })
    assert.equal(tolakKosong?.code, 'P0001', 'tolak butuh alasan')
    const { error } = await SPV.c.rpc('tinjau_outlet', { p_id: reqId, p_setujui: true, p_sales_id: A.id, p_hari: [1, 3, 3], p_kode: 'TEST-RLS-OT' })
    assert.ifError(error)
    const { data: row } = await admin.from('outlets').select('status, aktif, sales_id, hari, kode, ditinjau_oleh').eq('id', reqId).single()
    assert.deepEqual(row, { status: 'aktif', aktif: true, sales_id: A.id, hari: [1, 3], kode: 'TEST-RLS-OT', ditinjau_oleh: SPV.id })
    const { error: dua } = await SPV.c.rpc('tinjau_outlet', { p_id: reqId, p_setujui: false, p_catatan: 'x' })
    assert.equal(dua?.code, 'P0002', 'tidak bisa ditinjau dua kali')
  })

  console.log(`\n${ok} pengujian lolos.`)
} finally {
  if (created.length) {
    await admin.from('visits').delete().in('id', created)
  }
  await admin.from('products').delete().eq('sku', 'TEST-RLS')
  if (photos.length) await admin.storage.from('visit-photos').remove(photos)
  await admin.from('outlets').delete().eq('nama', 'Toko Uji RLS')
  const { data: reqFiles } = await admin.storage.from('outlet-photos').list(A.id, { search: 'test-rls-' })
  if (reqFiles?.length) await admin.storage.from('outlet-photos').remove(reqFiles.map((x) => `${A.id}/${x.name}`))
}

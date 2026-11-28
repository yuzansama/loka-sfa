import assert from 'node:assert/strict'
import { test } from 'node:test'
import { jarakText, meters, planRoute, travelled } from './route.ts'

// Titik di satu garis lintang, ±1,1 km per 0,01° bujur di sekitar Jember.
const at = (id: string, lng: number | null) => ({ id, lat: lng === null ? null : -8.17, lng })

test('planRoute: mulai dari titik terdekat, tanpa bolak-balik; tanpa koordinat di akhir', () => {
  const items = [at('C', 113.73), at('X', null), at('A', 113.71), at('D', 113.74), at('B', 113.72)]
  const { ordered, legs } = planRoute({ lat: -8.17, lng: 113.7 }, items)
  assert.deepEqual(ordered.map((x) => x.id), ['A', 'B', 'C', 'D', 'X'])
  assert.equal(legs.at(-1), null)
  assert.ok(Math.abs(legs[0]! - 1101) < 5, `leg pertama ${legs[0]}`)
})

test('planRoute: 2-opt memperbaiki urutan tetangga terdekat yang menyilang', () => {
  // Dari start, tetangga terdekat ke B dulu lalu harus balik jauh; 2-opt menemukan lintasan lebih pendek.
  const start = { lat: 0, lng: 0 }
  const items = [
    { id: 'B', lat: 0, lng: 0.011 },
    { id: 'A', lat: 0, lng: -0.01 },
    { id: 'C', lat: 0, lng: 0.03 },
  ]
  const nnLength = meters(start, items[0]) + meters(items[0], items[1]) + meters(items[1], items[2])
  const { ordered, legs } = planRoute(start, items)
  const total = legs.reduce<number>((s, d) => s + (d ?? 0), 0)
  assert.ok(total < nnLength, `2-opt ${total} < nn ${nnLength}`)
  assert.deepEqual(ordered.map((x) => x.id), ['A', 'B', 'C'])
})

test('planRoute: tanpa titik awal mulai dari item pertama; kosong aman', () => {
  assert.deepEqual(planRoute(null, []), { ordered: [], legs: [] })
  const { ordered, legs } = planRoute(null, [at('A', 113.7), at('B', 113.72), at('C', 113.71)])
  assert.equal(ordered.length, 3)
  assert.equal(legs[0], null)
  assert.equal(jarakText(845), '850 m')
  assert.equal(jarakText(1234), '1,2 km')
})

test('planRoute: pakai fungsi jarak dari luar (jarak jalan)', () => {
  // Garis lurus: A lebih dekat. Jarak jalan: A jauh (harus memutar) → B dulu.
  const start = { lat: 0, lng: 0 }
  const A = { id: 'A', lat: 0, lng: 0.01 }
  const B = { id: 'B', lat: 0, lng: 0.02 }
  const road = (a: { lng: number }, b: { lng: number }) => (a.lng === 0 && b.lng === 0.01 ? 99999 : 1000)
  const { ordered, legs } = planRoute(start, [A, B], road)
  assert.deepEqual(ordered.map((x) => x.id), ['B', 'A'])
  assert.deepEqual(legs, [1000, 1000])
  assert.equal(jarakText(714100), '714 km')
})

test('travelled: kelompok < 2 titik = 0', async () => {
  assert.deepEqual(await travelled([[], [{ lat: 0, lng: 0 }]]), [
    { m: 0, road: true },
    { m: 0, road: true },
  ])
})

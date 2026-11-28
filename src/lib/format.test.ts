import assert from 'node:assert/strict'
import { test } from 'node:test'
import { geoStatus } from './format.ts'

test('geoStatus: tanpa GPS, titik outlet kosong, dalam & luar radius 150 m', () => {
  assert.deepEqual(geoStatus({ check_in_lat: null, jarak_m: null }), { warn: true, text: 'Tanpa lokasi GPS' })
  assert.deepEqual(geoStatus({ check_in_lat: -8.17, jarak_m: null }), { warn: false, text: 'Titik outlet belum diset' })
  assert.deepEqual(geoStatus({ check_in_lat: -8.17, jarak_m: 150 }), { warn: false, text: '150 m dari outlet' })
  assert.deepEqual(geoStatus({ check_in_lat: -8.17, jarak_m: 151 }), { warn: true, text: '151 m dari outlet' })
  assert.equal(geoStatus({ check_in_lat: -8.17, jarak_m: 2340 }).text, '2,3 km dari outlet')
})

test('rangeOf / datesBetween: hari, 7 hari, bulan (termasuk lintas bulan & tahun kabisat)', async () => {
  const { rangeOf, datesBetween, rangeLabel } = await import('./format.ts')
  assert.deepEqual(rangeOf('hari', '2026-11-28'), { dari: '2026-11-28', sampai: '2026-11-28' })
  assert.deepEqual(rangeOf('minggu', '2026-12-03'), { dari: '2026-11-27', sampai: '2026-12-03' })
  assert.deepEqual(rangeOf('bulan', '2028-02-29'), { dari: '2028-02-01', sampai: '2028-02-29' })
  assert.equal(datesBetween('2026-11-27', '2026-12-03').length, 7)
  assert.deepEqual(datesBetween('2026-12-31', '2027-01-01'), ['2026-12-31', '2027-01-01'])
  assert.equal(rangeLabel('2026-11-01', '2026-11-28'), '1–28 November 2026')
})

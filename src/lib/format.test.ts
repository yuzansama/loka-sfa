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

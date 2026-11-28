import assert from 'node:assert/strict'
import { test } from 'node:test'
import { visitsToday } from './today.ts'

const day = (iso: string) => iso.slice(0, 10)
const done = (id: string, outlet_id: string, check_in = '2026-11-28T03:00:00Z') => ({ id, outlet_id, outlet_nama: outlet_id, check_in, hasil: 'order' as const, total: 1000 })

test('visitsToday: kunjungan selesai di server dihitung sudah dikunjungi (ACK D-06)', () => {
  const r = visitsToday([], [done('s1', 'A'), done('s2', 'B', '2026-11-27T03:00:00Z')], '2026-11-28', day)
  assert.deepEqual(r.map((v) => [v.outlet_id, v.status, v.hasil, v.estimasi]), [['A', 'selesai', 'order', 1000]])
})

test('visitsToday: kunjungan lokal menang untuk outlet yang sama; yang batal diabaikan', () => {
  const local = [
    { id: 'l1', outlet_id: 'A', outlet_nama: 'A', check_in: '2026-11-28T04:00:00Z', has_photo: false, status: 'aktif' as const },
    { id: 'l2', outlet_id: 'B', outlet_nama: 'B', check_in: '2026-11-28T04:00:00Z', has_photo: false, status: 'batal' as const },
  ]
  const r = visitsToday(local, [done('s1', 'A'), done('s2', 'B')], '2026-11-28', day)
  assert.deepEqual(r.map((v) => [v.id, v.status]), [['l1', 'aktif'], ['s2', 'selesai']])
  assert.deepEqual(visitsToday(local, undefined, '2026-11-28', day).map((v) => v.id), ['l1'])
})

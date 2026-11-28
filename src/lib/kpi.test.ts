import { test } from 'node:test'
import assert from 'node:assert/strict'
import { computeKpi, lineSubtotal, type KpiVisit } from './kpi.ts'

const at = (hm: string) => `2026-11-28T${hm}:00+07:00`
const item = (product_id: string, subtotal: number) => ({ product_id, nama: product_id, subtotal })
const visit = (v: Partial<KpiVisit> & Pick<KpiVisit, 'outlet_id' | 'sales_id' | 'check_in'>): KpiVisit => ({
  sales_nama: v.sales_id, check_out: null, hasil: null, total: 0, items: [], ...v,
})

// Data yang sama dengan contoh dashboard di prototype.
const visits: KpiVisit[] = [
  visit({ outlet_id: 'OT-007', sales_id: 'B', check_in: at('10:30') }),
  visit({ outlet_id: 'OT-005', sales_id: 'A', check_in: at('10:05'), check_out: at('10:20'), hasil: 'order', total: 268400,
    items: [item('KP', 120000), item('TH', 148400)] }),
  visit({ outlet_id: 'OT-004', sales_id: 'B', check_in: at('09:40'), check_out: at('10:02'), hasil: 'order', total: 504600,
    items: [item('DT', 210000), item('KP', 240000), item('SB', 54600)] }),
  visit({ outlet_id: 'OT-002', sales_id: 'A', check_in: at('09:10'), check_out: at('09:31'), hasil: 'tidak' }),
  visit({ outlet_id: 'OT-003', sales_id: 'B', check_in: at('08:45'), check_out: at('09:05'), hasil: 'order', total: 1503480,
    items: [item('DT', 630000), item('MY', 663480), item('TH', 210000)] }),
  visit({ outlet_id: 'OT-001', sales_id: 'A', check_in: at('08:30'), check_out: at('08:52'), hasil: 'order', total: 447750,
    items: [item('MN', 327750), item('TH', 82600), item('SB', 37400)] }),
]
const scheduled = ['OT-001', 'OT-002', 'OT-003', 'OT-004', 'OT-005', 'OT-006', 'OT-008']

test('KPI utama cocok dengan contoh prototype', () => {
  const k = computeKpi(visits, scheduled)
  assert.equal(k.terjadwal, 7)
  assert.equal(k.dikunjungi, 5) // OT-007 luar jadwal tidak dihitung
  assert.equal(Math.round(k.compliance! * 100), 71)
  assert.equal(k.selesai, 5)
  assert.equal(k.order, 4)
  assert.equal(k.strikeRate, 0.8)
  assert.equal(k.totalPenjualan, 2724230)
  assert.equal(Math.round(k.rataOrder!), 681058)
  assert.equal(k.durasiMenit, 20)
  assert.equal(k.diLapangan, 1)
})

test('per salesman urut penjualan tertinggi, kunjungan = yang selesai', () => {
  const [b, a] = computeKpi(visits, scheduled).perSales
  assert.deepEqual([b.sales_id, b.kunjungan, b.order, b.strikeRate, b.penjualan], ['B', 2, 2, 1, 2008080])
  assert.deepEqual([a.sales_id, a.kunjungan, a.order, a.penjualan], ['A', 3, 2, 716150])
  assert.equal(Math.round(a.strikeRate! * 100), 67)
})

test('produk terlaris: jumlah subtotal, top 6 urut menurun', () => {
  const top = computeKpi(visits, scheduled).terlaris
  assert.deepEqual(top.map((p) => [p.product_id, p.nilai]), [
    ['DT', 840000], ['MY', 663480], ['TH', 441000], ['KP', 360000], ['MN', 327750], ['SB', 92000],
  ])
})

test('tanpa data: rasio null, bukan NaN', () => {
  const k = computeKpi([], [])
  assert.equal(k.compliance, null)
  assert.equal(k.strikeRate, null)
  assert.equal(k.rataOrder, null)
  assert.equal(k.durasiMenit, null)
  assert.equal(k.totalPenjualan, 0)
})

test('subtotal baris memakai promo', () => {
  assert.equal(lineSubtotal(3, 115000, 5), 327750)
  assert.equal(lineSubtotal(2, 228000, 3), 442320)
  assert.equal(lineSubtotal(1, 98000, 0), 98000)
})

// Fungsi KPI dashboard (HANDOVER.md bagian 4). Murni, tanpa import, supaya bisa
// diuji langsung dengan `node --test`.

export type KpiVisit = {
  outlet_id: string
  sales_id: string
  sales_nama: string
  check_in: string
  check_out: string | null
  hasil: 'order' | 'tidak' | null
  total: number
  items: { product_id: string; nama: string; subtotal: number }[]
}

export type SalesRow = { sales_id: string; nama: string; kunjungan: number; order: number; strikeRate: number | null; penjualan: number }
export type ProductRow = { product_id: string; nama: string; nilai: number }

export type Kpi = {
  terjadwal: number
  dikunjungi: number
  compliance: number | null
  selesai: number
  order: number
  strikeRate: number | null
  totalPenjualan: number
  rataOrder: number | null
  durasiMenit: number | null
  diLapangan: number
  perSales: SalesRow[]
  terlaris: ProductRow[]
}

const ratio = (a: number, b: number) => (b > 0 ? a / b : null)

export function computeKpi(visits: KpiVisit[], scheduledOutletIds: string[]): Kpi {
  const scheduled = new Set(scheduledOutletIds)
  const dikunjungi = new Set(visits.filter((v) => scheduled.has(v.outlet_id)).map((v) => v.outlet_id)).size

  const done = visits.filter((v) => v.check_out !== null)
  const orders = done.filter((v) => v.hasil === 'order')
  const totalPenjualan = orders.reduce((s, v) => s + v.total, 0)
  const durasi = done.map((v) => (Date.parse(v.check_out!) - Date.parse(v.check_in)) / 60000)

  const sales = new Map<string, SalesRow>()
  for (const v of done) {
    const row = sales.get(v.sales_id) ?? { sales_id: v.sales_id, nama: v.sales_nama, kunjungan: 0, order: 0, strikeRate: null, penjualan: 0 }
    row.kunjungan++
    if (v.hasil === 'order') {
      row.order++
      row.penjualan += v.total
    }
    sales.set(v.sales_id, row)
  }
  const perSales = [...sales.values()]
    .map((r) => ({ ...r, strikeRate: ratio(r.order, r.kunjungan) }))
    .sort((a, b) => b.penjualan - a.penjualan)

  const products = new Map<string, ProductRow>()
  for (const v of orders) {
    for (const it of v.items) {
      const row = products.get(it.product_id) ?? { product_id: it.product_id, nama: it.nama, nilai: 0 }
      row.nilai += it.subtotal
      products.set(it.product_id, row)
    }
  }
  const terlaris = [...products.values()].sort((a, b) => b.nilai - a.nilai).slice(0, 6)

  return {
    terjadwal: scheduled.size,
    dikunjungi,
    compliance: ratio(dikunjungi, scheduled.size),
    selesai: done.length,
    order: orders.length,
    strikeRate: ratio(orders.length, done.length),
    totalPenjualan,
    rataOrder: ratio(totalPenjualan, orders.length),
    durasiMenit: durasi.length ? Math.round(durasi.reduce((s, d) => s + d, 0) / durasi.length) : null,
    diLapangan: visits.length - done.length,
    perSales,
    terlaris,
  }
}

/** Subtotal baris order: qty × harga × (1 − promo/100), dibulatkan ke sen (sama dengan RPC). */
export const lineSubtotal = (qty: number, harga: number, promoPct: number) =>
  Math.round(qty * harga * (1 - promoPct / 100) * 100) / 100

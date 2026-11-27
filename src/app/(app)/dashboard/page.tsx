import { EmptyState, Icon, StatusChip, visitState, type IconName } from '@/components/ui'
import { requireRole } from '@/lib/auth'
import { dayOfWeek, longDate, pickDate, rupiah, timeWIB } from '@/lib/format'
import { computeKpi, type KpiVisit } from '@/lib/kpi'
import { createClient } from '@/lib/supabase/server'
import { AutoRefresh } from './AutoRefresh'
import { CountUp } from './CountUp'

export const metadata = { title: 'Dashboard · RuteSales SFA' }

type Row = {
  id: string
  outlet_id: string
  sales_id: string
  check_in: string
  check_out: string | null
  hasil: 'order' | 'tidak' | null
  alasan: string | null
  total: number
  outlets: { nama: string; area: string } | null
  profiles: { nama: string } | null
  visit_items: { product_id: string; nama_snapshot: string; subtotal: number }[]
}

const pct = (x: number | null) => (x === null ? '–' : `${Math.round(x * 100)}%`)
const one = (v: string | string[] | undefined) => (typeof v === 'string' && v ? v : undefined)

export default async function DashboardPage({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  await requireRole('supervisor', 'admin')
  const sp = await searchParams
  const tanggal = pickDate(sp.tanggal)
  const salesId = one(sp.sales)
  const area = one(sp.area)
  const supabase = await createClient()

  let scheduledQ = supabase
    .from('outlets')
    .select('id')
    .eq('aktif', true)
    .not('sales_id', 'is', null)
    .contains('hari', [dayOfWeek(tanggal)])
  if (salesId) scheduledQ = scheduledQ.eq('sales_id', salesId)
  if (area) scheduledQ = scheduledQ.eq('area', area)

  let visitsQ = supabase
    .from('visits')
    .select('id, outlet_id, sales_id, check_in, check_out, hasil, alasan, total, outlets!inner(nama, area), profiles(nama), visit_items(product_id, nama_snapshot, subtotal)')
    .eq('tanggal', tanggal)
    .order('check_in', { ascending: false })
  if (salesId) visitsQ = visitsQ.eq('sales_id', salesId)
  if (area) visitsQ = visitsQ.eq('outlets.area', area)

  const [{ data: scheduled }, { data: visitRows }, { data: salesList }, { data: areaRows }] = await Promise.all([
    scheduledQ,
    visitsQ,
    supabase.from('profiles').select('id, nama').eq('role', 'sales').order('nama'),
    supabase.from('outlets').select('area').order('area'),
  ])

  const rows = (visitRows ?? []) as unknown as Row[]
  const visits: KpiVisit[] = rows.map((r) => ({
    outlet_id: r.outlet_id,
    sales_id: r.sales_id,
    sales_nama: r.profiles?.nama ?? '–',
    check_in: r.check_in,
    check_out: r.check_out,
    hasil: r.hasil,
    total: Number(r.total),
    items: r.visit_items.map((it) => ({ product_id: it.product_id, nama: it.nama_snapshot, subtotal: Number(it.subtotal) })),
  }))
  const k = computeKpi(visits, (scheduled ?? []).map((o) => o.id))
  const areas = [...new Set((areaRows ?? []).map((a) => a.area as string))]
  const maxProduk = k.terlaris[0]?.nilai ?? 0

  const pctOf = (x: number | null) => (x === null ? null : x * 100)
  const cards: { label: string; icon: IconName; value: number | null; kind: 'pct' | 'rupiah' | 'menit' | 'int'; sub: string; tone: string }[] = [
    { label: 'Visit compliance', icon: 'check', value: pctOf(k.compliance), kind: 'pct', sub: `${k.dikunjungi} dari ${k.terjadwal} outlet terjadwal`, tone: 'text-green' },
    { label: 'Strike rate', icon: 'target', value: pctOf(k.strikeRate), kind: 'pct', sub: 'kunjungan yang jadi order', tone: 'text-blue' },
    { label: 'Total penjualan', icon: 'wallet', value: k.totalPenjualan, kind: 'rupiah', sub: `${k.order} order`, tone: 'text-orange' },
    { label: 'Rata-rata order', icon: 'chart', value: k.rataOrder, kind: 'rupiah', sub: 'per order', tone: 'text-orange' },
    { label: 'Durasi kunjungan', icon: 'clock', value: k.durasiMenit, kind: 'menit', sub: 'rata-rata per outlet', tone: 'text-mute' },
    { label: 'Sedang di lapangan', icon: 'pin', value: k.diLapangan, kind: 'int', sub: 'kunjungan aktif', tone: 'text-blue' },
  ]

  return (
    <section className="page">
      <AutoRefresh />
      <p className="mb-1 text-[13px] leading-5 text-mute">{longDate(tanggal)}</p>
      <h1 className="h1">
        {k.order} order dari {k.selesai} kunjungan, total {rupiah(k.totalPenjualan)}
      </h1>

      <form className="mt-4 flex flex-wrap items-end gap-[10px]" aria-label="Filter dashboard">
        <input type="hidden" name="tanggal" value={tanggal} />
        <label className="label min-w-[160px] flex-[1_1_160px] sm:flex-none">
          Sales
          <select className="input" name="sales" defaultValue={salesId ?? ''}>
            <option value="">Semua sales</option>
            {(salesList ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.nama}
              </option>
            ))}
          </select>
        </label>
        <label className="label min-w-[160px] flex-[1_1_160px] sm:flex-none">
          Area
          <select className="input" name="area" defaultValue={area ?? ''}>
            <option value="">Semua area</option>
            {areas.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        </label>
        <button className="btn btn-ghost min-h-[47px]">Terapkan</button>
      </form>

      <div className="mt-5 grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-3">
        {cards.map((c, i) => (
          <div
            key={c.label}
            className={`${c.label === 'Total penjualan' ? 'hero' : 'panel'} rise px-4 py-[18px]`}
            style={{ '--i': i } as React.CSSProperties}
          >
            <p className="flex items-center gap-2 text-[14px] font-semibold text-mute">
              <span
                className={`grid size-8 place-items-center rounded-lg border border-line bg-panel2 ${
                  c.label === 'Total penjualan' ? 'text-sun' : c.tone
                }`}
              >
                <Icon name={c.icon} size={17} />
              </span>
              {c.label}
            </p>
            <p className="mt-2 font-display text-[30px] font-extrabold leading-[40px] tabular-nums">
              <CountUp value={c.value} kind={c.kind} />
            </p>
            <p className="text-[13px] text-mute">{c.sub}</p>
          </div>
        ))}
      </div>

      <div className="mt-7 grid gap-7 min-[900px]:grid-cols-2">
        <div>
          <h2 className="h2 mb-3">Per salesman</h2>
          <div className="panel px-4 py-1">
            {k.perSales.length === 0 ? (
              <EmptyState icon="route" title="Belum ada kunjungan selesai" text="Angka per salesman muncul setelah check-out pertama." />
            ) : (
              <table className="table stack">
                <thead>
                  <tr>
                    <th>Salesman</th>
                    <th className="num">Kunjungan</th>
                    <th className="num">Order</th>
                    <th className="num">Strike rate</th>
                    <th className="num">Penjualan</th>
                  </tr>
                </thead>
                <tbody>
                  {k.perSales.map((s) => (
                    <tr key={s.sales_id}>
                      <td data-label="Salesman">{s.nama}</td>
                      <td data-label="Kunjungan" className="num">{s.kunjungan}</td>
                      <td data-label="Order" className="num">{s.order}</td>
                      <td data-label="Strike rate" className="num">{pct(s.strikeRate)}</td>
                      <td data-label="Penjualan" className="num">{rupiah(s.penjualan)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>

        <div>
          <h2 className="h2 mb-3">Produk terlaris</h2>
          <div className="panel grid gap-4 p-4">
            {k.terlaris.length === 0 ? (
              <EmptyState icon="inbox" title="Belum ada order" text="Produk terlaris tampil di sini begitu ada order masuk." />
            ) : (
              k.terlaris.map((p, i) => (
                <div key={p.product_id} className="grid grid-cols-[minmax(96px,124px)_1fr_auto] items-center gap-[10px] text-[14px]">
                  <span>{p.nama}</span>
                  <span className="bar" aria-hidden="true">
                    <span
                      style={{ width: `${maxProduk ? (p.nilai / maxProduk) * 100 : 0}%`, animationDelay: `${i * 70}ms` }}
                    />
                  </span>
                  <span className="num">{rupiah(p.nilai)}</span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <h2 className="h2 mb-3 mt-7">Log kunjungan</h2>
      <div className="panel px-4 py-1">
        {rows.length === 0 ? (
          <EmptyState icon="pin" title="Belum ada kunjungan" text="Log terisi otomatis saat sales check-in. Halaman ini menyegarkan diri tiap 30 detik." />
        ) : (
          <table className="table stack">
            <thead>
              <tr>
                <th>Jam</th>
                <th>Outlet</th>
                <th>Salesman</th>
                <th>Hasil</th>
                <th className="num">Durasi</th>
                <th className="num">Nilai</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const state = visitState(r)
                return (
                  <tr key={r.id}>
                    <td data-label="Jam" className="tabular-nums">{timeWIB(r.check_in)}</td>
                    <td data-label="Outlet">{r.outlets?.nama}</td>
                    <td data-label="Salesman">{r.profiles?.nama ?? '–'}</td>
                    <td data-label="Hasil">
                      <span>
                        <StatusChip state={state} />
                        {r.alasan && <span className="mt-[2px] block text-[13px] text-mute">{r.alasan}</span>}
                      </span>
                    </td>
                    <td data-label="Durasi" className="num">
                      {r.check_out ? `${Math.round((Date.parse(r.check_out) - Date.parse(r.check_in)) / 60000)} mnt` : '–'}
                    </td>
                    <td data-label="Nilai" className="num">{r.hasil === 'order' ? rupiah(Number(r.total)) : '–'}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>
    </section>
  )
}

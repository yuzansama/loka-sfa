import { EmptyState, Icon, StatusChip, visitState, type IconName } from '@/components/ui'
import { requireRole } from '@/lib/auth'
import Link from 'next/link'
import { datesBetween, dayOfWeek, geoStatus, longDate, PERIODE, pickDate, pickPeriode, rangeLabel, rangeOf, rupiah, timeWIB, type Periode } from '@/lib/format'
import { computeKpi, type KpiVisit } from '@/lib/kpi'
import { jarakText, travelled, type Pt } from '@/lib/route'
import { fetchAll } from '@/lib/supabase/fetch-all'
import { createClient } from '@/lib/supabase/server'
import { AutoRefresh } from './AutoRefresh'
import { CountUp } from './CountUp'
import { DailyTrend, Sparkline, type DayPoint } from './DailyTrend'

export const metadata = { title: 'Dashboard · RuteSales SFA' }

type Row = {
  id: string
  tanggal: string
  outlet_id: string
  sales_id: string
  check_in: string
  check_out: string | null
  check_in_lat: number | null
  check_in_lng: number | null
  jarak_m: number | null
  foto_path: string | null
  created_at: string
  jam_dikoreksi: boolean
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
  const periode = pickPeriode(sp.periode)
  const { dari, sampai } = rangeOf(periode, tanggal)
  const days = datesBetween(dari, sampai)
  const multi = days.length > 1
  const salesId = one(sp.sales)
  const area = one(sp.area)
  const supabase = await createClient()

  // Outlet terjadwal: jadwal outlet saat ini diterapkan ke setiap hari dalam rentang.
  let scheduledQ = supabase.from('outlets').select('id, hari').eq('aktif', true).not('sales_id', 'is', null)
  if (salesId) scheduledQ = scheduledQ.eq('sales_id', salesId)
  if (area) scheduledQ = scheduledQ.eq('area', area)

  const visitsPage = (from: number, to: number) => {
    let q = supabase
      .from('visits')
      .select('id, tanggal, outlet_id, sales_id, check_in, check_out, hasil, alasan, total, check_in_lat, check_in_lng, jarak_m, foto_path, created_at, jam_dikoreksi, outlets!inner(nama, area), profiles(nama), visit_items(product_id, nama_snapshot, subtotal)')
      .gte('tanggal', dari)
      .lte('tanggal', sampai)
      .order('check_in', { ascending: false })
      .order('id')
    if (salesId) q = q.eq('sales_id', salesId)
    if (area) q = q.eq('outlets.area', area)
    return q.range(from, to)
  }

  const [{ data: scheduled }, allRows, { data: salesList }, { data: areaRows }] = await Promise.all([
    scheduledQ,
    fetchAll(visitsPage) as Promise<unknown> as Promise<Row[]>,
    supabase.from('profiles').select('id, nama').eq('role', 'sales').order('nama'),
    supabase.from('outlets').select('area').order('area'),
  ])
  const scheduledKeys = days.flatMap((d) =>
    (scheduled ?? []).filter((o) => (o.hari as number[]).includes(dayOfWeek(d))).map((o) => `${d}|${o.id}`),
  )
  // Log kunjungan: rentang panjang dibatasi 100 terbaru (semua ada di CSV).
  const LOG_MAX = 100
  const rows = multi ? allRows.slice(0, LOG_MAX) : allRows
  // Foto toko di bucket privat: URL bertanda tangan 1 jam, satu request untuk semua baris.
  const fotoPaths = rows.flatMap((r) => (r.foto_path ? [r.foto_path] : []))
  const fotoUrl = new Map<string, string>(
    fotoPaths.length
      ? ((await supabase.storage.from('visit-photos').createSignedUrls(fotoPaths, 3600)).data ?? []).flatMap((u) => (u.path && u.signedUrl ? [[u.path, u.signedUrl] as const] : []))
      : [],
  )
  const visits: KpiVisit[] = allRows.map((r) => ({
    // Kunci (tanggal, outlet): compliance rentang = pasangan hari-outlet terjadwal yang dikunjungi.
    outlet_id: `${r.tanggal}|${r.outlet_id}`,
    sales_id: r.sales_id,
    sales_nama: r.profiles?.nama ?? '–',
    check_in: r.check_in,
    check_out: r.check_out,
    hasil: r.hasil,
    total: Number(r.total),
    items: r.visit_items.map((it) => ({ product_id: it.product_id, nama: it.nama_snapshot, subtotal: Number(it.subtotal) })),
  }))
  const k = computeKpi(visits, scheduledKeys)

  // Jarak tempuh per salesman: titik check-in tiap sales per hari (urut jam), dijumlah dalam rentang.
  const legsOf = new Map<string, { sales_id: string; pts: Pt[] }>()
  for (const r of [...allRows].sort((a, b) => Date.parse(a.check_in) - Date.parse(b.check_in))) {
    if (r.check_in_lat === null || r.check_in_lng === null) continue
    const g = legsOf.get(`${r.sales_id}|${r.tanggal}`) ?? { sales_id: r.sales_id, pts: [] }
    g.pts.push({ lat: r.check_in_lat, lng: r.check_in_lng })
    legsOf.set(`${r.sales_id}|${r.tanggal}`, g)
  }
  const groups = [...legsOf.values()]
  const kmRes = await travelled(groups.map((g) => g.pts))
  const kmOf = new Map<string, { m: number; road: boolean }>()
  groups.forEach((g, i) => {
    const prev = kmOf.get(g.sales_id) ?? { m: 0, road: true }
    kmOf.set(g.sales_id, { m: prev.m + kmRes[i].m, road: prev.road && kmRes[i].road })
  })

  // Tren harian (rentang > 1 hari) dan tren per salesman.
  const byDay = new Map<string, DayPoint>(days.map((d) => [d, { tanggal: d, penjualan: 0, order: 0, kunjungan: 0 }]))
  const salesDaily = new Map<string, number[]>()
  for (const r of allRows) {
    if (!r.check_out) continue
    const p = byDay.get(r.tanggal)
    if (!p) continue
    p.kunjungan++
    if (r.hasil === 'order') {
      p.order++
      p.penjualan += Number(r.total)
      const arr = salesDaily.get(r.sales_id) ?? days.map(() => 0)
      arr[days.indexOf(r.tanggal)] += Number(r.total)
      salesDaily.set(r.sales_id, arr)
    }
  }
  const trend = [...byDay.values()]
  const filters = { ...(salesId ? { sales: salesId } : {}), ...(area ? { area } : {}) }
  const exportHref = (jenis: 'kunjungan' | 'order') => `/api/export?${new URLSearchParams({ jenis, dari, sampai, ...filters })}`
  const periodeHref = (p: Periode) => `/dashboard?${new URLSearchParams({ tanggal, periode: p, ...filters })}`
  const areas = [...new Set((areaRows ?? []).map((a) => a.area as string))]
  const maxProduk = k.terlaris[0]?.nilai ?? 0

  const pctOf = (x: number | null) => (x === null ? null : x * 100)
  // Kartu KPI putih (total penjualan & rata-rata ada di kartu biru tua besar).
  const cards: { label: string; icon: IconName; value: number | null; kind: 'pct' | 'menit' | 'int'; sub: string; tone: string; bar?: string }[] = [
    { label: 'Visit compliance', icon: 'check', value: pctOf(k.compliance), kind: 'pct', sub: `${k.dikunjungi} dari ${k.terjadwal} outlet terjadwal`, tone: 'bg-[#e3f5ee] text-green', bar: 'bg-green' },
    { label: 'Strike rate', icon: 'target', value: pctOf(k.strikeRate), kind: 'pct', sub: 'kunjungan yang jadi order', tone: 'bg-pale text-blue', bar: 'bg-blue' },
    { label: 'Durasi kunjungan', icon: 'clock', value: k.durasiMenit, kind: 'menit', sub: 'rata-rata per outlet', tone: 'bg-pale text-mute' },
    { label: 'Sedang di lapangan', icon: 'pin', value: k.diLapangan, kind: 'int', sub: 'kunjungan aktif', tone: 'bg-pale text-blue' },
  ]

  return (
    <section className="page">
      <AutoRefresh />
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-1 text-[13px] leading-5 text-mute">{multi ? rangeLabel(dari, sampai) : longDate(tanggal)}</p>
          <h1 className="h1">
            {k.order} order dari {k.selesai} kunjungan
          </h1>
        </div>

      <form className="flex flex-wrap items-center gap-2" aria-label="Filter dashboard">
        <input type="hidden" name="tanggal" value={tanggal} />
        <input type="hidden" name="periode" value={periode} />
        <label className="min-w-[150px] flex-[1_1_150px] sm:flex-none">
          <span className="sr-only">Sales</span>
          <select className="input font-semibold" name="sales" defaultValue={salesId ?? ''}>
            <option value="">Semua sales</option>
            {(salesList ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.nama}
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-[150px] flex-[1_1_150px] sm:flex-none">
          <span className="sr-only">Area</span>
          <select className="input font-semibold" name="area" defaultValue={area ?? ''}>
            <option value="">Semua area</option>
            {areas.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        </label>
        <button className="btn btn-ghost min-h-[47px]">Terapkan</button>
      </form>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Periode" className="flex gap-1 rounded-[12px] bg-panel2 p-1">
          {(Object.keys(PERIODE) as Periode[]).map((p) => (
            <Link
              key={p}
              href={periodeHref(p)}
              aria-current={p === periode ? 'page' : undefined}
              className={`rounded-[10px] px-3 py-2 text-[14px] font-semibold ${p === periode ? 'bg-panel text-ink shadow-sm' : 'text-mute hover:text-ink'}`}
            >
              {p === 'hari' ? 'Harian' : p === 'minggu' ? '7 hari' : 'Bulanan'}
            </Link>
          ))}
        </nav>
        <p className="flex flex-wrap items-center gap-2 text-[14px]">
          <span className="text-mute">Unduh CSV (bisa dibuka Excel):</span>
          {/* Tautan biasa (bukan Link) supaya browser mengunduh file. */}
          <a className="btn btn-soft" href={exportHref('kunjungan')}>
            Kunjungan
          </a>
          <a className="btn btn-soft" href={exportHref('order')}>
            Order per produk
          </a>
        </p>
      </div>

      {multi && (
        <div className="mt-5">
          <DailyTrend points={trend} />
        </div>
      )}

      <div className="mt-6 grid grid-cols-[repeat(auto-fit,minmax(220px,1fr))] gap-[14px]">
        <div className="hero rise flex flex-col justify-between gap-3 p-[22px] min-[500px]:col-span-2">
          <p className="flex items-center gap-2 text-[14px] font-semibold text-mute">
            <Icon name="wallet" size={18} className="text-sun" /> Total penjualan
          </p>
          <p className="font-display text-[clamp(30px,5vw,40px)] font-extrabold leading-tight tracking-[-0.02em] tabular-nums">
            <CountUp value={k.totalPenjualan} kind="rupiah" />
          </p>
          <p className="flex flex-wrap gap-2 text-[13px] font-semibold">
            <span className="rounded-pill bg-white/10 px-[11px] py-[5px]">{k.order} order</span>
            <span className="rounded-pill bg-white/10 px-[11px] py-[5px]">
              Rata-rata {k.rataOrder === null ? '–' : rupiah(k.rataOrder)}
            </span>
          </p>
        </div>
        {cards.map((c, i) => (
          <div key={c.label} className="panel rise flex flex-col gap-2 p-5" style={{ '--i': i + 1 } as React.CSSProperties}>
            <p className="flex items-center gap-2 text-[14px] font-semibold text-mute">
              <span className={`grid size-8 place-items-center rounded-[10px] ${c.tone}`}>
                <Icon name={c.icon} size={18} />
              </span>
              {c.label}
            </p>
            <p className="font-display text-[30px] font-extrabold leading-[38px] tabular-nums">
              <CountUp value={c.value} kind={c.kind} />
            </p>
            {c.bar && (
              <span className="h-2 overflow-hidden rounded-pill bg-pale" aria-hidden="true">
                <span className={`block h-full rounded-pill ${c.bar}`} style={{ width: `${Math.min(100, c.value ?? 0)}%` }} />
              </span>
            )}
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
                    <th className="num">Jarak</th>
                    {multi && <th>Tren</th>}
                  </tr>
                </thead>
                <tbody>
                  {k.perSales.map((s) => (
                    <tr key={s.sales_id}>
                      <td data-label="Salesman">
                        <span className="flex items-center gap-[10px] font-bold">
                          <span className="grid size-8 shrink-0 place-items-center rounded-pill bg-pale text-[12px] font-extrabold text-deep" aria-hidden="true">
                            {s.nama
                              .split(/\s+/)
                              .map((w) => w[0])
                              .join('')
                              .slice(0, 2)
                              .toUpperCase()}
                          </span>
                          {s.nama}
                        </span>
                      </td>
                      <td data-label="Kunjungan" className="num">{s.kunjungan}</td>
                      <td data-label="Order" className="num">{s.order}</td>
                      <td data-label="Strike rate" className="num">{pct(s.strikeRate)}</td>
                      <td data-label="Penjualan" className="num font-extrabold">{rupiah(s.penjualan)}</td>
                      <td data-label="Jarak" className="num">
                        {(() => {
                          const km = kmOf.get(s.sales_id)
                          return km ? `± ${jarakText(km.m)}${km.road ? '' : '*'}` : '–'
                        })()}
                      </td>
                      {multi && (
                        <td data-label="Tren">
                          <Sparkline values={salesDaily.get(s.sales_id) ?? days.map(() => 0)} label={`Penjualan harian ${s.nama}`} />
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          {k.perSales.length > 0 && (
            <p className="mt-2 text-[12px] text-mute">
              Jarak = total jarak lewat jalan antar titik check-in tiap hari, bukan pelacakan GPS.
              {[...kmOf.values()].some((v) => !v.road) && ' * sebagian dihitung garis lurus (server rute tidak merespons).'}
            </p>
          )}
        </div>

        <div>
          <h2 className="h2 mb-3">Produk terlaris</h2>
          <div className="panel grid gap-4 p-4">
            {k.terlaris.length === 0 ? (
              <EmptyState icon="inbox" title="Belum ada order" text="Produk terlaris tampil di sini begitu ada order masuk." />
            ) : (
              k.terlaris.map((p, i) => (
                <div key={p.product_id} className="grid gap-[6px] text-[13px]">
                  <span className="flex justify-between gap-3">
                    <span className="min-w-0 truncate font-semibold">{p.nama}</span>
                    <span className="num font-extrabold">{rupiah(p.nilai)}</span>
                  </span>
                  <span className="bar" aria-hidden="true">
                    <span
                      style={{ width: `${maxProduk ? (p.nilai / maxProduk) * 100 : 0}%`, animationDelay: `${i * 70}ms` }}
                    />
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      <h2 className="h2 mb-3 mt-7">Log kunjungan</h2>
      {multi && allRows.length > LOG_MAX && (
        <p className="-mt-2 mb-3 text-[13px] text-mute">
          Menampilkan {LOG_MAX} kunjungan terbaru dari {allRows.length}. Unduh CSV untuk semuanya.
        </p>
      )}
      <div className="panel px-4 py-1">
        {rows.length === 0 ? (
          <EmptyState icon="pin" title="Belum ada kunjungan" text="Log terisi otomatis saat sales check-in. Halaman ini menyegarkan diri tiap 30 detik." />
        ) : (
          <table className="table stack">
            <thead>
              <tr>
                <th>{multi ? 'Waktu' : 'Jam'}</th>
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
                    <td data-label={multi ? 'Waktu' : 'Jam'} className="tabular-nums">
                      {multi && (
                        <span className="block text-[12px] text-mute">
                          {r.tanggal.slice(8)}/{r.tanggal.slice(5, 7)}
                        </span>
                      )}
                      {timeWIB(r.check_in)}
                    </td>
                    <td data-label="Outlet">
                      <span>
                        {r.outlets?.nama}
                        {r.foto_path && fotoUrl.get(r.foto_path) && (
                          <a
                            href={fotoUrl.get(r.foto_path)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="ml-2 text-[13px] font-semibold text-blue underline"
                          >
                            Foto
                          </a>
                        )}
                        {/* Disinkron > 5 menit setelah check-in = dicatat saat offline (Fase 3b). */}
                        {Date.parse(r.created_at) - Date.parse(r.check_in) > 5 * 60000 && (
                          <span className="mt-[2px] block text-[12px] text-mute">Dicatat offline, terkirim {timeWIB(r.created_at)}</span>
                        )}
                        {r.jam_dikoreksi && (
                          <span className="mt-[2px] flex items-center gap-1 text-[12px] font-semibold text-verm">
                            <Icon name="alert" size={13} />
                            Jam HP tidak wajar, dipakai jam server
                          </span>
                        )}
                        {(() => {
                          const geo = geoStatus(r)
                          return (
                            geo.warn && (
                              <span className="mt-[2px] flex items-center gap-1 text-[12px] font-semibold text-verm">
                                <Icon name="alert" size={13} />
                                {geo.text}
                              </span>
                            )
                          )
                        })()}
                      </span>
                    </td>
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

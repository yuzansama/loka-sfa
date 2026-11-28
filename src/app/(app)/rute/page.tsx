import Link from 'next/link'
import { Fragment } from 'react'
import { BottomNav } from '@/components/BottomNav'
import { GeoCheckInForm } from '@/components/GeoCheckInForm'
import { OfflineSnapshot } from '@/components/OfflineSnapshot'
import { RouteFromHere } from '@/components/RouteFromHere'
import { RouteMap, type MapStop } from '@/components/RouteMap'
import { EmptyState, Icon, Notice, StatusChip, visitState } from '@/components/ui'
import { requireRole } from '@/lib/auth'
import { dayOfWeek, greetingWIB, longDate, pickDate, rupiah, timeWIB, todayWIB } from '@/lib/format'
import { directionsUrl, jarakText, planRoute, roadDistance, travelled, type Pt } from '@/lib/route'
import { createClient } from '@/lib/supabase/server'
import { logout } from '../../login/actions'
import { checkIn } from './actions'

export const metadata = { title: 'Rute saya · RuteSales SFA' }

type Outlet = { id: string; nama: string; area: string; tipe: string; lat: number | null; lng: number | null }
type Visit = {
  id: string
  outlet_id: string
  check_in: string
  check_out: string | null
  hasil: 'order' | 'tidak' | null
  total: number
  alasan: string | null
  check_in_lat: number | null
  check_in_lng: number | null
  outlets: Outlet | null
}

/** "?dari=-8.17,113.70" → titik awal rute (dari tombol "Urutkan dari lokasi saya"). */
function parsePt(v: string | string[] | undefined): Pt | null {
  if (typeof v !== 'string') return null
  const [lat, lng] = v.split(',').map(Number)
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null
}

/** Cincin progres X dari Y (SVG). */
function ProgressRing({ done, total }: { done: number; total: number }) {
  const r = 30
  const c = 2 * Math.PI * r
  const frac = total ? done / total : 0
  return (
    <div
      className="relative grid size-[76px] shrink-0 place-items-center"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={done}
      aria-label="Progress rute"
    >
      <svg width="76" height="76" viewBox="0 0 76 76" className="absolute inset-0 -rotate-90" aria-hidden="true">
        <circle cx="38" cy="38" r={r} fill="none" stroke="rgb(255 255 255 / 0.16)" strokeWidth="7" />
        <circle
          className="ring-fill"
          cx="38"
          cy="38"
          r={r}
          fill="none"
          stroke="var(--color-sun)"
          strokeWidth="7"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - frac)}
        />
      </svg>
      <span className="font-display text-[18px] font-extrabold tabular-nums">
        {done}/{total}
      </span>
    </div>
  )
}

const OUTLET_COLS = 'id, nama, area, tipe, lat, lng, hari, sales_id'
type SnapRow = Outlet & { hari: number[]; sales_id: string | null }
// ponytail: batas tetap; naikkan / jadikan pencarian penuh kalau satu area punya ratusan outlet.
const NEARBY_MAX = 200
const SEARCH_MAX = 20

export default async function RutePage({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const profile = await requireRole('sales')
  const sp = await searchParams
  const tanggal = pickDate(sp.tanggal)
  const isToday = tanggal === todayWIB()
  const supabase = await createClient()

  const [{ data: route }, { data: visits }, { data: all }, { data: active }, { data: products }, { data: reviews }] = await Promise.all([
    supabase
      .from('outlets')
      .select('id, nama, area, tipe, lat, lng')
      .eq('aktif', true)
      .eq('sales_id', profile.id)
      .contains('hari', [dayOfWeek(tanggal)])
      .order('area')
      .order('nama'),
    supabase
      .from('visits')
      .select('id, outlet_id, check_in, check_out, hasil, total, alasan, check_in_lat, check_in_lng, outlets(id, nama, area, tipe, lat, lng)')
      .eq('sales_id', profile.id)
      .eq('tanggal', tanggal)
      .order('check_in', { ascending: false }),
    // Outlet milik sales ini (semua hari) — dasar data offline & area kerjanya. Bukan semua outlet perusahaan (skalabilitas SC-01).
    supabase.from('outlets').select(OUTLET_COLS).eq('aktif', true).eq('sales_id', profile.id).order('area').order('nama'),
    supabase.from('visits').select('id, outlet_id, check_in, foto_path, outlets(nama)').eq('sales_id', profile.id).is('check_out', null).maybeSingle(),
    supabase.from('products').select('id, sku, nama, harga, promo_pct').eq('aktif', true).order('nama'),
    // Data offline yang bentrok dan sedang / sudah ditinjau supervisor (7 hari terakhir).
    supabase
      .from('sync_reviews')
      .select('id, outlet_nama, status, catatan_review')
      .eq('sales_id', profile.id)
      .gte('created_at', new Date(Date.parse(`${tanggal}T00:00:00+07:00`) - 6 * 864e5).toISOString())
      .order('created_at', { ascending: false })
      .limit(5),
  ])

  const outlets = (route ?? []) as Outlet[]
  const allVisits = (visits ?? []) as unknown as Visit[]
  const byOutlet = new Map<string, Visit>()
  for (const v of allVisits) if (!byOutlet.has(v.outlet_id)) byOutlet.set(v.outlet_id, v)

  const routeIds = new Set(outlets.map((o) => o.id))
  const extraVisits = [...byOutlet.values()].filter((v) => !routeIds.has(v.outlet_id) && v.outlets)
  // Urutan: yang sudah dikunjungi (urut jam check-in), lalu sisa outlet diurutkan jadi rute terpendek
  // mulai dari lokasi sales (tombol) atau titik check-in terakhir hari ini.
  const visited = [
    ...outlets.filter((o) => byOutlet.has(o.id)).map((o) => ({ outlet: o, visit: byOutlet.get(o.id), luar: false, leg: null as number | null, from: '' })),
    ...extraVisits.map((v) => ({ outlet: v.outlets!, visit: v, luar: true, leg: null as number | null, from: '' })),
  ].sort((a, b) => Date.parse(a.visit!.check_in) - Date.parse(b.visit!.check_in))
  const lastFix = allVisits.find((v) => v.check_in_lat !== null && v.check_in_lng !== null) // terbaru dulu
  const fromHere = parsePt(sp.dari)
  const start: Pt | null = fromHere ?? (lastFix ? { lat: lastFix.check_in_lat!, lng: lastFix.check_in_lng! } : null)
  const pending = outlets.filter((o) => !byOutlet.has(o.id))
  const road = isToday
    ? await roadDistance([...(start ? [start] : []), ...pending.flatMap((o) => (o.lat !== null && o.lng !== null ? [{ lat: o.lat, lng: o.lng }] : []))])
    : null
  const plan = planRoute(start, pending, road ?? undefined)
  const startLabel = fromHere ? 'lokasi Anda' : lastFix ? 'check-in terakhir' : null
  const rows = [
    ...visited,
    ...plan.ordered.map((o, i) => ({
      outlet: o,
      visit: undefined,
      luar: false,
      leg: plan.legs[i],
      from: i === 0 ? (startLabel ?? '') : plan.ordered[i - 1].nama,
    })),
  ]
  const pendingCount = plan.ordered.length
  // Jarak tempuh = antar titik check-in hari itu (urut jam), bukan pelacakan GPS terus-menerus.
  const [tempuh] = await travelled([
    allVisits
      .filter((v) => v.check_in_lat !== null && v.check_in_lng !== null)
      .sort((a, b) => Date.parse(a.check_in) - Date.parse(b.check_in))
      .map((v) => ({ lat: v.check_in_lat!, lng: v.check_in_lng! })),
  ])
  const mapStops: MapStop[] = rows.flatMap(({ outlet, visit, leg, from }, i) =>
    outlet.lat !== null && outlet.lng !== null
      ? [
          {
            id: outlet.id,
            nama: outlet.nama,
            lat: outlet.lat,
            lng: outlet.lng,
            n: i + 1,
            state: visitState(visit),
            jarak: !visit && leg !== null ? `± ${jarakText(leg)} ${road ? 'lewat jalan' : 'garis lurus'} dari ${from}` : null,
          },
        ]
      : [],
  )
  const mapPath: Pt[] = [
    ...(start ? [start] : []),
    ...plan.ordered.flatMap((o) => (o.lat !== null && o.lng !== null ? [{ lat: o.lat, lng: o.lng }] : [])),
  ]
  const selesai = outlets.filter((o) => byOutlet.get(o.id)?.check_out).length
  const orderVisits = allVisits.filter((v) => v.check_out && v.hasil === 'order')
  const totalOrder = orderVisits.reduce((s, v) => s + Number(v.total), 0)
  const doneCount = allVisits.filter((v) => v.check_out).length
  const strikeRate = doneCount ? `${Math.round((orderVisits.length / doneCount) * 100)}%` : '–'
  // Luar rute: hasil pencarian (?cari=), selain itu outlet milik sendiri + outlet lain di area kerjanya (maks NEARBY_MAX).
  const mine = (all ?? []) as SnapRow[]
  const areas = [...new Set(mine.map((o) => o.area))]
  const cari = typeof sp.cari === 'string' ? sp.cari.trim().slice(0, 40) : ''
  const [{ data: nearby }, { data: found }] = await Promise.all([
    areas.length
      ? supabase.from('outlets').select(OUTLET_COLS).eq('aktif', true).in('area', areas).or(`sales_id.is.null,sales_id.neq.${profile.id}`).order('nama').limit(NEARBY_MAX)
      : Promise.resolve({ data: [] }),
    isToday && cari.length >= 2
      ? supabase.from('outlets').select(OUTLET_COLS).eq('aktif', true).ilike('nama', `%${cari.replace(/[%_\\]/g, (c) => '\\' + c)}%`).order('nama').limit(SEARCH_MAX)
      : Promise.resolve({ data: null }),
  ])
  const snapOutlets = [...mine, ...((nearby ?? []) as SnapRow[]).filter((o) => o.sales_id !== profile.id)]
  const others = ((found ?? snapOutlets) as SnapRow[]).filter((o) => !routeIds.has(o.id))
  const activeName = (active?.outlets as { nama?: string } | null)?.nama

  return (
    <>
    <section className="page" id="v-rute">
      <Notice pesan={sp.pesan} ok={sp.ok} />
      {/* Data untuk mode offline (halaman /lapangan): rute, produk, kunjungan aktif. */}
      <OfflineSnapshot
        snapshot={{
          user_id: profile.id,
          company: profile.companyCode,
          company_nama: profile.company,
          nama: profile.nama,
          outlets: snapOutlets.map((o) => ({
            id: o.id,
            nama: o.nama,
            area: o.area,
            tipe: o.tipe,
            hari: o.hari,
            sales_id: o.sales_id,
            lat: o.lat,
            lng: o.lng,
          })),
          products: (products ?? []).map((p) => ({ ...p, harga: Number(p.harga), promo_pct: Number(p.promo_pct) })),
          active: active
            ? { id: active.id, outlet_id: active.outlet_id, outlet_nama: activeName ?? 'Outlet', check_in: active.check_in, has_photo: Boolean(active.foto_path) }
            : null,
          // Kunjungan selesai hari ini: mode offline menandainya selesai, bukan menawarkan check-in ulang (ACK D-06).
          done: isToday
            ? allVisits
                .filter((v) => v.check_out)
                .map((v) => ({
                  id: v.id,
                  outlet_id: v.outlet_id,
                  outlet_nama: v.outlets?.nama ?? 'Outlet',
                  check_in: v.check_in,
                  hasil: v.hasil,
                  total: Number(v.total),
                }))
            : [],
        }}
      />
      {(reviews ?? []).length > 0 && (
        <div className="panel mb-4 grid gap-1 px-4 py-3 text-[13px]">
          <p className="font-semibold">Data offline yang ditinjau supervisor</p>
          {(reviews ?? []).map((r) => (
            <p key={r.id} className="text-mute">
              {r.outlet_nama}:{' '}
              <span className="font-semibold text-ink">
                {r.status === 'menunggu' ? 'menunggu' : r.status === 'diterapkan' ? 'diterapkan (data HP dipakai)' : 'ditolak (data server tetap)'}
              </span>
              {r.catatan_review ? ` · ${r.catatan_review}` : ''}
            </p>
          ))}
        </div>
      )}
      {active && !rows.some((r) => r.visit?.id === active.id) && (
        <p className="panel glow mb-4 flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-[14px]">
          <span className="text-blue">
            <span aria-hidden="true">◉ </span>Kunjungan aktif{activeName ? ` di ${activeName}` : ''}
          </span>
          <Link className="btn btn-primary" href={`/kunjungan/${active.id}`}>
            Lanjutkan
          </Link>
        </p>
      )}

      {/* Kartu ringkasan */}
      <div className="hero rise grid gap-4 p-5">
        <div className="flex items-center gap-4">
        <ProgressRing done={selesai} total={outlets.length} />
        <div className="min-w-0 flex-1">
          <p className="text-[13px] leading-5 text-mute">
            <span className="font-semibold text-sun">{profile.company}</span> · {longDate(tanggal)}
          </p>
          <h1 className="font-display text-[clamp(22px,4.2vw,32px)] font-extrabold leading-tight tracking-[-0.02em]">
            {isToday ? `${greetingWIB()}, ${profile.nama}` : 'Rute kunjungan'}
          </h1>
          <p className="mt-1 text-[14px] text-mute">
            <span className="whitespace-nowrap">
              <span className="text-ink">{selesai}</span> dari {outlets.length} outlet selesai
            </span>
            {extraVisits.length > 0 && <span className="block">{extraVisits.length} kunjungan luar rute</span>}
          </p>
        </div>
        </div>
        <div className="grid grid-cols-2 gap-[10px]">
          <div className="col-span-2 min-w-0 rounded-[14px] bg-white/10 px-[14px] py-3">
            <p className="text-[12px] text-mute">Order {isToday ? 'hari ini' : ''}</p>
            <p className="truncate font-display text-[20px] font-extrabold tabular-nums">{rupiah(totalOrder)}</p>
            <p className="text-[12px] text-mute">{orderVisits.length} order</p>
          </div>
          <div className="min-w-0 rounded-[14px] bg-white/10 px-[14px] py-3">
            <p className="text-[12px] text-mute">Strike rate</p>
            <p className="font-display text-[20px] font-extrabold tabular-nums">{strikeRate}</p>
            <p className="text-[12px] text-mute">dari {doneCount} selesai</p>
          </div>
          <div className="min-w-0 rounded-[14px] bg-white/10 px-[14px] py-3">
            <p className="text-[12px] text-mute">Jarak tempuh</p>
            <p className="font-display text-[20px] font-extrabold tabular-nums">± {jarakText(tempuh.m)}</p>
            <p className="text-[12px] text-mute">{tempuh.road ? 'lewat jalan' : 'garis lurus'}</p>
          </div>
        </div>
      </div>

      <div className="mb-[10px] mt-6 flex items-baseline justify-between gap-3">
        <h2 className="font-display text-[18px] font-extrabold tracking-[-0.01em]">Rute kunjungan</h2>
        {isToday && (
          <span className="flex gap-4">
            <Link href="/outlet/baru" className="text-[14px] font-bold text-blue">
              + Toko baru
            </Link>
            <a href="#luar-rute" className="text-[14px] font-bold text-blue">
              + Luar rute
            </a>
          </span>
        )}
      </div>
      {isToday && pendingCount > 1 && (
        <p className="-mt-1 mb-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-mute">
          <Icon name="route" size={15} />
          <span>{startLabel ? `Urutan disarankan dari ${startLabel}.` : 'Urutan disarankan.'}</span>
          <RouteFromHere />
        </p>
      )}
      {isToday && mapStops.length > 0 && <RouteMap start={start} stops={mapStops} path={mapPath} />}

      {rows.length === 0 ? (
        <div className="panel rise">
          <EmptyState icon="route" title="Tidak ada outlet terjadwal" text="Hari ini kosong. Pilih outlet di luar rute di bawah kalau ada kunjungan tambahan." />
        </div>
      ) : (
        <ol className="grid gap-3" id="route" aria-label="Urutan kunjungan">
          {rows.map(({ outlet, visit, luar, leg, from }, i) => {
            const state = visitState(visit)
            return (
              <li
                key={outlet.id}
                id={`o-${outlet.id}`}
                className="tl-item rise"
                data-state={state}
                data-done={visit?.check_out ? '' : undefined}
                style={{ '--i': i } as React.CSSProperties}
              >
                <span className="tl-dot" aria-hidden="true">
                  {state === 'order' ? '✓' : state === 'tidak' ? '✕' : i + 1}
                </span>
                {(() => {
                  const info = (
                    <div className="min-w-0">
                      <h3 className="font-display text-[16px] font-bold leading-6">
                        <span className="sr-only">{i + 1}. </span>
                        {outlet.nama}
                      </h3>
                      {/* titik pemisah menempel di akhir bagian, jadi baris baru tidak pernah diawali "·" */}
                      <p className="text-[13px] leading-5 text-mute">
                        {[outlet.area, outlet.tipe, luar && 'luar rute'].filter(Boolean).map((part, j, arr) => (
                          <Fragment key={j}>
                            <span className="whitespace-nowrap">
                              {part}
                              {j < arr.length - 1 && ' ·'}
                            </span>{' '}
                          </Fragment>
                        ))}
                      </p>
                      {!visit && isToday && (outlet.lat === null ? (
                        <p className="text-[12px] leading-5 text-mute">Titik lokasi outlet belum diset</p>
                      ) : (
                        <p className="flex flex-wrap items-center gap-x-2 text-[12px] leading-5 text-mute tabular-nums">
                          {leg !== null && (
                            <span>
                              ± {jarakText(leg)} {road ? 'lewat jalan' : 'garis lurus'} dari {from}
                            </span>
                          )}
                          <a
                            href={directionsUrl({ lat: outlet.lat, lng: outlet.lng! })}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-semibold text-blue underline"
                          >
                            Arahkan
                          </a>
                        </p>
                      ))}
                      {visit && (
                        <p className="flex items-center gap-1 text-[12px] leading-5 text-mute tabular-nums">
                          <Icon name="clock" size={13} />
                          {visit.check_out ? `${timeWIB(visit.check_in)}–${timeWIB(visit.check_out)}` : `sejak ${timeWIB(visit.check_in)}`}
                        </p>
                      )}
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <StatusChip state={state} />
                        {state === 'tidak' && visit?.alasan && <span className="text-[13px] text-mute">{visit.alasan}</span>}
                      </div>
                    </div>
                  )
                  // Kunjungan selesai: seluruh kartu jadi tautan ke detail, nilai order di kanan.
                  if (visit?.check_out)
                    return (
                      <Link href={`/kunjungan/${visit.id}`} className="panel card-link flex items-center justify-between gap-3 px-4 py-[14px]">
                        {info}
                        {state === 'order' && (
                          <span className="shrink-0 font-display text-[15px] font-extrabold tabular-nums">{rupiah(visit.total)}</span>
                        )}
                      </Link>
                    )
                  if (state === 'aktif')
                    return (
                      <div className="panel glow grid gap-3 px-4 py-[14px]">
                        {info}
                        <Link className="btn btn-primary w-full" href={`/kunjungan/${visit!.id}`}>
                          Lanjutkan kunjungan
                        </Link>
                      </div>
                    )
                  return (
                    <div className="panel flex items-center justify-between gap-3 px-4 py-[14px]">
                      {info}
                      {isToday && (
                        <GeoCheckInForm action={checkIn} className="grid shrink-0 justify-items-end gap-1">
                          <input type="hidden" name="outlet_id" value={outlet.id} />
                          <button className="btn btn-primary px-[14px] text-[15px]">Check-in</button>
                        </GeoCheckInForm>
                      )}
                    </div>
                  )
                })()}
              </li>
            )
          })}
        </ol>
      )}

      {isToday && (
        <form method="get" action="/rute#luar-rute" className="mt-5 flex flex-wrap items-center gap-2" role="search">
          <label className="sr-only" htmlFor="cari">
            Cari outlet di luar rute
          </label>
          <input id="cari" name="cari" className="input min-w-0 flex-[1_1_200px]" minLength={2} maxLength={40} defaultValue={cari} placeholder="Cari outlet luar rute (nama)…" />
          <button className="btn btn-soft">Cari</button>
          {cari && (
            <a href="/rute#luar-rute" className="text-[13px] font-semibold text-blue underline">
              Reset
            </a>
          )}
        </form>
      )}
      {isToday && (
        <GeoCheckInForm action={checkIn} id="luar-rute" className="panel mt-2 flex scroll-mt-20 flex-wrap items-center gap-[10px] p-3">
          <span className="flex items-center gap-2 px-1 text-[14px] text-mute max-sm:w-full">
            <Icon name="pin" size={18} /> Kunjungan luar rute
          </span>
          <label className="sr-only" htmlFor="extra">
            Outlet di luar rute
          </label>
          <select id="extra" name="outlet_id" className="input min-w-0 flex-[1_1_240px]" required defaultValue="">
            <option value="" disabled>
              {cari ? (others.length ? `${others.length} hasil untuk "${cari}"` : `Tidak ada outlet "${cari}"`) : 'Pilih outlet di area Anda…'}
            </option>
            {others.map((o) => (
              <option key={o.id} value={o.id}>
                {o.nama} · {o.area}
              </option>
            ))}
          </select>
          <button className="btn btn-ghost min-h-[47px] max-sm:w-full">Check-in luar rute</button>
        </GeoCheckInForm>
      )}
      <p className="mt-2 text-[13px] leading-5 text-mute">
        Check-in mencatat jam (WIB) dan lokasi GPS. Izinkan akses lokasi di browser supaya jarak ke outlet tercatat.
      </p>
    </section>
    <BottomNav activeVisitId={active?.id ?? null} nama={profile.nama} logout={logout} />
    </>
  )
}

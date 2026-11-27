import Link from 'next/link'
import { BottomNav } from '@/components/BottomNav'
import { EmptyState, Icon, Notice, StatusChip, visitState } from '@/components/ui'
import { requireRole } from '@/lib/auth'
import { dayOfWeek, greetingWIB, longDate, pickDate, rupiah, todayWIB } from '@/lib/format'
import { createClient } from '@/lib/supabase/server'
import { logout } from '../../login/actions'
import { checkIn } from './actions'

export const metadata = { title: 'Rute saya · RuteSales SFA' }

type Outlet = { id: string; nama: string; area: string; tipe: string }
type Visit = {
  id: string
  outlet_id: string
  check_out: string | null
  hasil: 'order' | 'tidak' | null
  total: number
  alasan: string | null
  outlets: Outlet | null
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

export default async function RutePage({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const profile = await requireRole('sales')
  const sp = await searchParams
  const tanggal = pickDate(sp.tanggal)
  const isToday = tanggal === todayWIB()
  const supabase = await createClient()

  const [{ data: route }, { data: visits }, { data: all }, { data: active }] = await Promise.all([
    supabase
      .from('outlets')
      .select('id, nama, area, tipe')
      .eq('aktif', true)
      .eq('sales_id', profile.id)
      .contains('hari', [dayOfWeek(tanggal)])
      .order('area')
      .order('nama'),
    supabase
      .from('visits')
      .select('id, outlet_id, check_out, hasil, total, alasan, outlets(id, nama, area, tipe)')
      .eq('sales_id', profile.id)
      .eq('tanggal', tanggal)
      .order('check_in', { ascending: false }),
    supabase.from('outlets').select('id, nama, area, tipe').eq('aktif', true).order('area').order('nama'),
    supabase.from('visits').select('id, outlets(nama)').eq('sales_id', profile.id).is('check_out', null).maybeSingle(),
  ])

  const outlets = (route ?? []) as Outlet[]
  const allVisits = (visits ?? []) as unknown as Visit[]
  const byOutlet = new Map<string, Visit>()
  for (const v of allVisits) if (!byOutlet.has(v.outlet_id)) byOutlet.set(v.outlet_id, v)

  const routeIds = new Set(outlets.map((o) => o.id))
  const extraVisits = [...byOutlet.values()].filter((v) => !routeIds.has(v.outlet_id) && v.outlets)
  const rows = [
    ...outlets.map((o) => ({ outlet: o, visit: byOutlet.get(o.id), luar: false })),
    ...extraVisits.map((v) => ({ outlet: v.outlets!, visit: v, luar: true })),
  ]
  const selesai = outlets.filter((o) => byOutlet.get(o.id)?.check_out).length
  const orderVisits = allVisits.filter((v) => v.check_out && v.hasil === 'order')
  const totalOrder = orderVisits.reduce((s, v) => s + Number(v.total), 0)
  const others = ((all ?? []) as Outlet[]).filter((o) => !routeIds.has(o.id))
  const activeName = (active?.outlets as { nama?: string } | null)?.nama

  return (
    <>
    <section className="page" id="v-rute">
      <Notice pesan={sp.pesan} ok={sp.ok} />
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
      <div className="hero rise flex flex-wrap items-center gap-x-5 gap-y-4 p-5">
        <ProgressRing done={selesai} total={outlets.length} />
        <div className="min-w-0 flex-[1_1_180px]">
          <p className="text-[13px] leading-5 text-mute">{longDate(tanggal)}</p>
          <h1 className="font-display text-[clamp(22px,4.2vw,32px)] font-extrabold leading-tight tracking-[-0.02em]">
            {isToday ? `${greetingWIB()}, ${profile.nama}` : 'Rute kunjungan'}
          </h1>
          <p className="mt-1 text-[14px] text-mute">
            <span className="whitespace-nowrap">
              <span className="text-ink">{selesai}</span> dari {outlets.length} outlet selesai
            </span>
            {extraVisits.length > 0 && (
              <>
                {' '}
                <span className="whitespace-nowrap">· {extraVisits.length} luar rute</span>
              </>
            )}
          </p>
        </div>
        <div className="grid min-w-[150px] gap-[2px] rounded-lg border border-line bg-panel2 px-4 py-3 max-sm:flex-1">
          <span className="flex items-center gap-2 text-[13px] text-mute">
            <Icon name="wallet" size={16} /> Total order {isToday ? 'hari ini' : ''}
          </span>
          <span className="font-display text-[22px] font-extrabold tabular-nums">{rupiah(totalOrder)}</span>
          <span className="text-[12px] text-mute">{orderVisits.length} order</span>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="panel rise mt-5">
          <EmptyState icon="route" title="Tidak ada outlet terjadwal" text="Hari ini kosong. Pilih outlet di luar rute di bawah kalau ada kunjungan tambahan." />
        </div>
      ) : (
        <ol className="mt-5 grid gap-[10px]" id="route" aria-label="Urutan kunjungan">
          {rows.map(({ outlet, visit, luar }, i) => {
            const state = visitState(visit)
            return (
              <li
                key={outlet.id}
                className="tl-item rise"
                data-state={state}
                data-done={visit?.check_out ? '' : undefined}
                style={{ '--i': i } as React.CSSProperties}
              >
                <span className="tl-dot" aria-hidden="true">
                  {state === 'order' ? '✓' : state === 'tidak' ? '✕' : i + 1}
                </span>
                <div
                  className={`panel grid grid-cols-1 items-center gap-x-4 gap-y-3 px-4 py-[14px] sm:grid-cols-[1fr_auto] ${
                    state === 'aktif' ? 'glow' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <h3 className="font-display text-[17px] font-bold leading-7 tracking-[-0.01em]">
                      <span className="sr-only">{i + 1}. </span>
                      {outlet.nama}
                    </h3>
                    <p className="text-[14px] leading-[22px] text-mute">
                      {outlet.area} · <span className="whitespace-nowrap">{outlet.tipe}</span>
                      {luar && (
                        <>
                          {' '}
                          <span className="whitespace-nowrap">· luar rute</span>
                        </>
                      )}
                    </p>
                    <div className="mt-[6px] flex flex-wrap items-center gap-2">
                      <StatusChip state={state} extra={state === 'order' ? rupiah(visit!.total) : undefined} />
                      {state === 'tidak' && visit?.alasan && <span className="text-[13px] text-mute">{visit.alasan}</span>}
                    </div>
                  </div>
                  <div className="grid">
                    {state === 'aktif' ? (
                      <Link className="btn btn-primary" href={`/kunjungan/${visit!.id}`}>
                        Lanjutkan
                      </Link>
                    ) : visit ? (
                      <Link className="btn btn-ghost" href={`/kunjungan/${visit.id}`}>
                        Lihat
                      </Link>
                    ) : isToday ? (
                      <form action={checkIn} className="grid">
                        <input type="hidden" name="outlet_id" value={outlet.id} />
                        <button className="btn btn-primary">Check-in</button>
                      </form>
                    ) : null}
                  </div>
                </div>
              </li>
            )
          })}
        </ol>
      )}

      {isToday && (
        <form action={checkIn} className="panel mt-5 flex flex-wrap items-center gap-[10px] p-3">
          <span className="flex items-center gap-2 px-1 text-[14px] text-mute max-sm:w-full">
            <Icon name="pin" size={18} /> Kunjungan luar rute
          </span>
          <label className="sr-only" htmlFor="extra">
            Outlet di luar rute
          </label>
          <select id="extra" name="outlet_id" className="input min-w-0 flex-[1_1_240px]" required defaultValue="">
            <option value="" disabled>
              Pilih outlet di luar rute…
            </option>
            {others.map((o) => (
              <option key={o.id} value={o.id}>
                {o.nama} · {o.area}
              </option>
            ))}
          </select>
          <button className="btn btn-ghost min-h-[47px] max-sm:w-full">Check-in luar rute</button>
        </form>
      )}
      <p className="mt-2 text-[13px] leading-5 text-mute">
        Check-in mencatat jam (WIB). Geo-tag GPS dan foto toko menyusul di Fase 2.
      </p>
    </section>
    <BottomNav activeVisitId={active?.id ?? null} nama={profile.nama} logout={logout} />
    </>
  )
}

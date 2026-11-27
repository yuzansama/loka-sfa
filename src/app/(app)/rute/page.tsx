import Link from 'next/link'
import { Notice, StatusChip, visitState } from '@/components/ui'
import { requireRole } from '@/lib/auth'
import { dayOfWeek, longDate, pickDate, rupiah, todayWIB } from '@/lib/format'
import { createClient } from '@/lib/supabase/server'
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
  const byOutlet = new Map<string, Visit>()
  for (const v of (visits ?? []) as unknown as Visit[]) if (!byOutlet.has(v.outlet_id)) byOutlet.set(v.outlet_id, v)

  const routeIds = new Set(outlets.map((o) => o.id))
  const extraVisits = [...byOutlet.values()].filter((v) => !routeIds.has(v.outlet_id) && v.outlets)
  const rows = [
    ...outlets.map((o) => ({ outlet: o, visit: byOutlet.get(o.id), luar: false })),
    ...extraVisits.map((v) => ({ outlet: v.outlets!, visit: v, luar: true })),
  ]
  const selesai = outlets.filter((o) => byOutlet.get(o.id)?.check_out).length
  const others = ((all ?? []) as Outlet[]).filter((o) => !routeIds.has(o.id))
  const activeName = (active?.outlets as { nama?: string } | null)?.nama

  return (
    <section className="page" id="v-rute">
      <Notice pesan={sp.pesan} ok={sp.ok} />
      {active && !rows.some((r) => r.visit?.id === active.id) && (
        <p className="panel mb-4 flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-[14px]">
          <span className="text-blue">
            <span aria-hidden="true">◉ </span>Kunjungan aktif{activeName ? ` di ${activeName}` : ''}
          </span>
          <Link className="btn btn-primary" href={`/kunjungan/${active.id}`}>
            Lanjutkan
          </Link>
        </p>
      )}
      <p className="mb-1 text-[13px] leading-5 text-mute">{longDate(tanggal)}</p>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h1 className="h1">{isToday ? 'Rute kunjungan hari ini' : 'Rute kunjungan'}</h1>
        <div className="min-w-[260px] max-w-narrow flex-1 pb-[1px]">
          <p className="mb-2 text-[13px] font-medium">
            {selesai} dari {outlets.length} outlet selesai
          </p>
          <div
            className="h-[10px] overflow-hidden rounded-pill border border-line bg-panel2"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={outlets.length}
            aria-valuenow={selesai}
            aria-label="Progress rute"
          >
            <div className="h-full bg-green" style={{ width: `${outlets.length ? (selesai / outlets.length) * 100 : 0}%` }} />
          </div>
        </div>
      </div>

      {rows.length === 0 ? (
        <p className="panel mt-[22px] px-4 py-6 text-[15px] text-mute">Tidak ada outlet terjadwal untuk tanggal ini.</p>
      ) : (
        <ol className="mt-[22px] grid gap-[10px]" id="route">
          {rows.map(({ outlet, visit, luar }, i) => {
            const state = visitState(visit)
            return (
              <li
                key={outlet.id}
                className="panel grid grid-cols-[36px_1fr] items-center gap-x-[14px] px-4 py-[14px] sm:grid-cols-[44px_1fr_auto]"
              >
                <span className="text-center font-display text-[34px] font-light text-mute">{i + 1}</span>
                <div className="min-w-0">
                  <h3 className="font-display text-[18px] font-semibold leading-7 tracking-[-0.01em]">{outlet.nama}</h3>
                  <p className="text-[14px] leading-[22px] text-mute">
                    {outlet.area} · {outlet.tipe}
                    {luar && ' · luar rute'}
                  </p>
                  <div className="mt-[6px] flex flex-wrap items-center gap-2">
                    <StatusChip state={state} extra={state === 'order' ? rupiah(visit!.total) : undefined} />
                    {state === 'tidak' && visit?.alasan && <span className="text-[13px] text-mute">{visit.alasan}</span>}
                  </div>
                </div>
                <div className="col-span-2 mt-3 grid sm:col-span-1 sm:mt-0">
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
              </li>
            )
          })}
        </ol>
      )}

      {isToday && (
        <form action={checkIn} className="mt-[18px] flex flex-wrap gap-[10px]">
          <label className="sr-only" htmlFor="extra">
            Outlet di luar rute
          </label>
          <select id="extra" name="outlet_id" className="input min-w-0 flex-[1_1_280px] px-4" required defaultValue="">
            <option value="" disabled>
              Pilih outlet di luar rute…
            </option>
            {others.map((o) => (
              <option key={o.id} value={o.id}>
                {o.nama} · {o.area}
              </option>
            ))}
          </select>
          <button className="btn btn-ghost min-h-[47px]">Kunjungan luar rute</button>
        </form>
      )}
      <p className="mt-2 text-[13px] leading-5 text-mute">
        Check-in mencatat jam (WIB). Geo-tag GPS dan foto toko menyusul di Fase 2.
      </p>
    </section>
  )
}

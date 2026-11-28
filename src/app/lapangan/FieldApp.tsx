'use client'

import { useCallback, useEffect, useState } from 'react'
import { GeoCheckInForm } from '@/components/GeoCheckInForm'
import { PhotoCapture } from '@/components/PhotoCapture'
import { SyncStatus } from '@/components/SyncStatus'
import { EmptyState, Icon, StatusChip, type VisitState } from '@/components/ui'
import { dayOfWeek, longDate, rupiah, timeWIB, todayWIB } from '@/lib/format'
import { lineSubtotal } from '@/lib/kpi'
import { visitsToday } from '@/lib/offline/today'
import { directionsUrl, jarakText, planRoute } from '@/lib/route'
import {
  getLocalVisits,
  getSnapshot,
  notifyChanged,
  OFFLINE_EVENT,
  putLocalVisit,
  queueAdd,
  queueAll,
  queueDel,
  type LocalVisit,
  type Snapshot,
} from '@/lib/offline/store'
import { Elapsed, OrderForm } from '../(app)/kunjungan/[id]/OrderForm'

const dateWIB = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date(iso))

/**
 * Mode lapangan offline: rute, check-in, foto, order, check-out dari data yang tersimpan di HP.
 * Semua langkah masuk antrian dan dikirim ke /api/sync saat ada koneksi.
 */
export function FieldApp() {
  const [snap, setSnap] = useState<Snapshot | null | undefined>(undefined)
  const [visits, setVisits] = useState<LocalVisit[]>([])
  const [openId, setOpenId] = useState<string | null>(null)
  const [online, setOnline] = useState(true)
  const [pending, setPending] = useState(0)

  const load = useCallback(async () => {
    try {
      const s = (await getSnapshot()) ?? null
      setSnap(s)
      let list = await getLocalVisits()
      // Kunjungan aktif dari server (check-in online, lalu sinyal hilang) ikut ditampilkan.
      if (s?.active && !list.some((v) => v.id === s.active!.id)) {
        list = [...list, { ...s.active, status: 'aktif' }]
      }
      setVisits(list)
      setPending((await queueAll()).length)
    } catch {
      setSnap(null)
    }
  }, [])

  useEffect(() => {
    const t = setTimeout(load, 0)
    const sync = () => setOnline(navigator.onLine)
    sync()
    window.addEventListener(OFFLINE_EVENT, load)
    window.addEventListener('online', sync)
    window.addEventListener('offline', sync)
    return () => {
      clearTimeout(t)
      window.removeEventListener(OFFLINE_EVENT, load)
      window.removeEventListener('online', sync)
      window.removeEventListener('offline', sync)
    }
  }, [load])

  if (snap === undefined) return <p className="page text-mute">Memuat data di HP…</p>
  if (!snap) {
    return (
      <section className="page">
        <div className="panel">
          <EmptyState
            icon="route"
            title="Data rute belum ada di HP ini"
            text="Buka app sekali saat ada sinyal (halaman Rute), supaya rute dan produk tersimpan untuk dipakai offline."
          />
        </div>
      </section>
    )
  }

  const today = todayWIB()
  const dow = dayOfWeek(today)
  const scheduled = snap.outlets.filter((o) => o.sales_id === snap.user_id && o.hari.includes(dow))
  const todays = visitsToday(visits, snap.done, today, dateWIB)
  // Urutan sama dengan versi online: yang sudah dikunjungi dulu, sisanya rute terpendek
  // mulai dari outlet kunjungan terakhir (titik outlet, karena GPS kunjungan tidak disimpan di HP).
  const pt = (o: { lat?: number | null; lng?: number | null }) => ({ lat: o.lat ?? null, lng: o.lng ?? null })
  const visitedIds = new Set(todays.map((v) => v.outlet_id))
  const lastVisited = [...todays].sort((a, b) => Date.parse(b.check_in) - Date.parse(a.check_in))[0]
  const lastOutlet = lastVisited && snap.outlets.find((o) => o.id === lastVisited.outlet_id)
  const startPt = lastOutlet && lastOutlet.lat != null && lastOutlet.lng != null ? { lat: lastOutlet.lat, lng: lastOutlet.lng } : null
  const plan = planRoute(startPt, scheduled.filter((o) => !visitedIds.has(o.id)).map((o) => ({ ...o, ...pt(o) })))
  const legOf = new Map(plan.ordered.map((o, i) => [o.id, plan.legs[i]]))
  const fromOf = new Map(plan.ordered.map((o, i) => [o.id, i === 0 ? (lastOutlet?.nama ?? '') : plan.ordered[i - 1].nama]))
  const mine = [...scheduled.filter((o) => visitedIds.has(o.id)), ...plan.ordered]
  const active = visits.find((v) => v.status === 'aktif')
  const opened = visits.find((v) => v.id === openId && v.status === 'aktif')
  const others = snap.outlets.filter((o) => !mine.some((m) => m.id === o.id))
  const base = { user_id: snap.user_id, company: snap.company, created_at: new Date().toISOString() }

  async function checkIn(fd: FormData) {
    const outlet = snap!.outlets.find((o) => o.id === fd.get('outlet_id'))
    if (!outlet || active) return
    const lat = fd.get('lat') ? Number(fd.get('lat')) : null
    const lng = fd.get('lng') ? Number(fd.get('lng')) : null
    const v: LocalVisit = { id: crypto.randomUUID(), outlet_id: outlet.id, outlet_nama: outlet.nama, check_in: new Date().toISOString(), has_photo: false, status: 'aktif' }
    await putLocalVisit(v)
    await queueAdd({ ...base, op: 'checkin', visit_id: v.id, outlet_nama: v.outlet_nama, outlet_id: outlet.id, check_in: v.check_in, lat, lng })
    notifyChanged()
    setOpenId(v.id)
  }

  async function savePhoto(fd: FormData) {
    const v = visits.find((x) => x.id === fd.get('visit_id'))
    const foto = fd.get('foto')
    if (!v || !(foto instanceof Blob)) return
    await queueAdd({ ...base, op: 'photo', visit_id: v.id, outlet_nama: v.outlet_nama, foto })
    await putLocalVisit({ ...v, has_photo: true })
    notifyChanged()
  }

  async function checkOut(fd: FormData) {
    const v = visits.find((x) => x.id === fd.get('visit_id'))
    if (!v) return
    const hasil = fd.get('hasil') === 'order' ? 'order' : 'tidak'
    const items = (JSON.parse(String(fd.get('items') || '[]')) as { product_id: string; qty: number }[]).filter((i) => i.qty > 0)
    if (hasil === 'order' && !items.length) return alert('Order kosong: isi minimal satu produk.')
    const alasan = hasil === 'tidak' ? String(fd.get('alasan') || '') : null
    if (hasil === 'tidak' && !alasan) return alert('Pilih alasan tanpa order.')
    const estimasi = items.reduce((s, it) => {
      const p = snap!.products.find((x) => x.id === it.product_id)
      return s + (p ? lineSubtotal(it.qty, p.harga, p.promo_pct) : 0)
    }, 0)
    await queueAdd({
      ...base,
      op: 'checkout',
      visit_id: v.id,
      outlet_nama: v.outlet_nama,
      hasil,
      items: hasil === 'order' ? items : [],
      alasan,
      catatan: String(fd.get('catatan') || '').trim() || null,
      check_out: new Date().toISOString(),
      estimasi,
    })
    await putLocalVisit({ ...v, status: 'selesai', hasil, estimasi })
    notifyChanged()
    setOpenId(null)
  }

  async function cancel(v: LocalVisit) {
    if (!confirm(`Batalkan check-in di ${v.outlet_nama}?`)) return
    const queued = (await queueAll()).filter((q) => q.visit_id === v.id)
    if (queued.some((q) => q.op === 'checkin')) {
      // Check-in belum pernah terkirim: cukup buang dari HP.
      for (const q of queued) await queueDel(q.seq!)
    } else {
      await queueAdd({ ...base, op: 'cancel', visit_id: v.id, outlet_nama: v.outlet_nama })
    }
    await putLocalVisit({ ...v, status: 'batal' })
    notifyChanged()
    setOpenId(null)
  }

  const stateOf = (outletId: string): { state: VisitState; v?: LocalVisit } => {
    const v = todays.find((x) => x.outlet_id === outletId)
    if (!v) return { state: 'belum' }
    return { state: v.status === 'aktif' ? 'aktif' : v.hasil === 'order' ? 'order' : 'tidak', v }
  }

  return (
    <>
      <header className="app-bar sticky top-0 z-10">
        <div className="page-x flex items-center justify-between gap-3 py-3">
          <p className="font-display text-[19px] font-extrabold">
            Rute<span className="text-(--bar-accent,#f5b800)">Sales</span>
          </p>
          <p className="text-right text-[13px] leading-tight text-mute">
            {snap.nama}
            <span className="block font-semibold">{snap.company_nama}</span>
          </p>
        </div>
      </header>
      <section className="page">
        {!online ? (
          <p className="mb-3 flex items-center gap-2 rounded-[12px] bg-sun px-3 py-2 text-[13px] font-semibold text-ink">
            <Icon name="alert" size={16} />
            Mode offline. Semua yang dicatat disimpan di HP dan dikirim saat ada sinyal.
          </p>
        ) : (
          <div className="mb-3 grid gap-2 rounded-[12px] bg-pale px-3 py-3 text-[13px] font-semibold text-blue">
            <p className="flex items-center gap-2">
              <Icon name="check" size={16} />
              {pending ? 'Ada koneksi. Sinkronkan dulu data di bawah, lalu kembali ke versi online.' : 'Ada koneksi dan semua data sudah tersinkron.'}
            </p>
            {/* Navigasi penuh (bukan client-side) supaya halaman online dimuat ulang dari server. */}
            <a href="/rute" className={`btn ${pending ? 'btn-soft' : 'btn-primary'} w-full`}>
              Kembali ke versi online
            </a>
          </div>
        )}
        <SyncStatus refreshOnDone={false} lockOnline={false} />

        {opened ? (
          <VisitPanel
            v={opened}
            products={snap.products}
            onBack={() => setOpenId(null)}
            onPhoto={savePhoto}
            onCheckout={checkOut}
            onCancel={() => cancel(opened)}
          />
        ) : (
          <>
            <h1 className="font-display text-[22px] font-extrabold">Rute {longDate(today)}</h1>
            <p className="mb-4 text-[12px] text-mute">Data rute tersimpan {timeWIB(snap.saved_at)} · {dateWIB(snap.saved_at) === today ? 'hari ini' : longDate(dateWIB(snap.saved_at))}</p>
            {active && (
              <button type="button" className="panel glow mb-4 flex w-full items-center justify-between gap-3 px-4 py-3 text-left" onClick={() => setOpenId(active.id)}>
                <span>
                  <span className="block text-[13px] text-mute">Kunjungan aktif</span>
                  <span className="font-bold">{active.outlet_nama}</span>
                </span>
                <span className="btn btn-primary">Lanjutkan</span>
              </button>
            )}
            {mine.length === 0 ? (
              <div className="panel">
                <EmptyState icon="route" title="Tidak ada outlet terjadwal" text="Pakai check-in luar rute di bawah kalau ada kunjungan." />
              </div>
            ) : (
              <ol className="grid gap-3">
                {mine.map((o) => {
                  const { state, v } = stateOf(o.id)
                  return (
                    <li key={o.id} className="panel flex items-center justify-between gap-3 px-4 py-[14px]">
                      <div className="min-w-0">
                        <p className="font-display text-[16px] font-bold">{o.nama}</p>
                        <p className="text-[13px] text-mute">{o.area} · {o.tipe}</p>
                        {state === 'belum' && o.lat != null && o.lng != null && (
                          <p className="flex flex-wrap gap-x-2 text-[12px] text-mute tabular-nums">
                            {legOf.get(o.id) != null && <span>± {jarakText(legOf.get(o.id)!)} garis lurus dari {fromOf.get(o.id)}</span>}
                            <a href={directionsUrl({ lat: o.lat, lng: o.lng })} target="_blank" rel="noopener noreferrer" className="font-semibold text-blue underline">
                              Arahkan
                            </a>
                          </p>
                        )}
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          <StatusChip state={state} />
                          {v?.estimasi ? <span className="text-[13px] text-mute">± {rupiah(v.estimasi)}</span> : null}
                        </div>
                      </div>
                      {state === 'belum' && !active && (
                        <GeoCheckInForm action={checkIn} className="shrink-0">
                          <input type="hidden" name="outlet_id" value={o.id} />
                          <button className="btn btn-primary px-[14px] text-[15px]">Check-in</button>
                        </GeoCheckInForm>
                      )}
                    </li>
                  )
                })}
              </ol>
            )}
            {!active && others.length > 0 && (
              <GeoCheckInForm action={checkIn} className="panel mt-5 flex flex-wrap items-center gap-[10px] p-3">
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
              </GeoCheckInForm>
            )}
          </>
        )}
      </section>
    </>
  )
}

function VisitPanel({
  v,
  products,
  onBack,
  onPhoto,
  onCheckout,
  onCancel,
}: {
  v: LocalVisit
  products: Snapshot['products']
  onBack: () => void
  onPhoto: (fd: FormData) => Promise<void>
  onCheckout: (fd: FormData) => Promise<void>
  onCancel: () => void
}) {
  return (
    <div className="grid gap-4">
      <div className="hero visit-head">
        <button type="button" onClick={onBack} className="mb-2 text-[13px] font-semibold text-sun">
          ← Kembali ke rute
        </button>
        <h1 className="font-display text-[24px] font-extrabold leading-tight">{v.outlet_nama}</h1>
        <p className="mt-1 text-[13px] text-mute">
          Check-in {timeWIB(v.check_in)} · <Elapsed since={v.check_in} />
        </p>
      </div>
      {!v.has_photo ? (
        <div className="panel grid gap-3 p-4">
          <p className="text-[15px] font-bold">Ambil foto toko dulu</p>
          <p className="text-[13px] leading-5 text-mute">Foto disimpan di HP dan dikirim saat ada sinyal.</p>
          <PhotoCapture visitId={v.id} action={onPhoto} label="Ambil foto toko" />
        </div>
      ) : (
        <>
          <p className="flex items-center gap-2 text-[13px] text-mute">
            <Icon name="check" size={16} /> Foto toko tersimpan
          </p>
          <OrderForm visitId={v.id} products={products} action={onCheckout} />
          <p className="text-[12px] text-mute">Total final dihitung server saat sinkron, dengan harga terbaru.</p>
        </>
      )}
      <button type="button" className="btn btn-soft w-full" onClick={onCancel}>
        Batalkan check-in
      </button>
    </div>
  )
}


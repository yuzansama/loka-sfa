import Link from 'next/link'
import { notFound } from 'next/navigation'
import { BottomNav } from '@/components/BottomNav'
import { Icon, Notice, StatusChip, visitState } from '@/components/ui'
import { requireRole } from '@/lib/auth'
import { geoStatus, longDate, rupiah, timeWIB } from '@/lib/format'
import { createClient } from '@/lib/supabase/server'
import { logout } from '../../../login/actions'
import { OfflineActive } from '@/components/OfflineSnapshot'
import { PhotoCapture } from '@/components/PhotoCapture'
import { cancelVisit, checkout, uploadPhoto } from './actions'
import { Elapsed, OrderForm, type Product } from './OrderForm'

export const metadata = { title: 'Kunjungan · RuteSales SFA' }

type Visit = {
  id: string
  outlet_id: string
  tanggal: string
  check_in: string
  check_out: string | null
  check_in_lat: number | null
  jarak_m: number | null
  foto_path: string | null
  hasil: 'order' | 'tidak' | null
  alasan: string | null
  catatan: string | null
  total: number
  luar_rute: boolean
  outlets: { nama: string; area: string; tipe: string; alamat: string | null } | null
  visit_items: { id: string; nama_snapshot: string; harga_snapshot: number; disc_pct: number; qty: number; subtotal: number }[]
}

export default async function KunjunganPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<Record<string, string | string[]>>
}) {
  const profile = await requireRole('sales')
  const [{ id }, sp] = await Promise.all([params, searchParams])
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound()

  const supabase = await createClient()
  // RLS: sales hanya bisa membaca kunjungan miliknya sendiri.
  const { data } = await supabase
    .from('visits')
    .select('id, outlet_id, tanggal, check_in, check_out, hasil, alasan, catatan, total, luar_rute, check_in_lat, jarak_m, foto_path, outlets(nama, area, tipe, alamat), visit_items(id, nama_snapshot, harga_snapshot, disc_pct, qty, subtotal)')
    .eq('id', id)
    .maybeSingle()
  if (!data) notFound()
  const visit = data as unknown as Visit
  // Foto di bucket privat: URL bertanda tangan, berlaku 1 jam.
  const fotoUrl = visit.foto_path
    ? (await supabase.storage.from('visit-photos').createSignedUrl(visit.foto_path, 3600)).data?.signedUrl
    : undefined
  const state = visitState(visit)

  let products: Product[] = []
  let activeVisitId: string | null = visit.check_out ? null : visit.id
  if (!visit.check_out) {
    const { data: rows } = await supabase
      .from('products')
      .select('id, sku, nama, harga, promo_pct')
      .eq('aktif', true)
      .order('nama')
    products = ((rows ?? []) as Product[]).map((p) => ({ ...p, harga: Number(p.harga), promo_pct: Number(p.promo_pct) }))
  } else {
    const { data: active } = await supabase.from('visits').select('id').eq('sales_id', profile.id).is('check_out', null).maybeSingle()
    activeVisitId = active?.id ?? null
  }

  return (
    <>
      <section className="page max-sm:pb-0">
        {/* Kepala kunjungan biru tua */}
        <div className="hero visit-head">
          <div className="flex items-center gap-3">
            <Link
              href="/rute"
              className="grid size-11 shrink-0 place-items-center rounded-[14px] bg-white/10 text-white transition-colors hover:bg-white/20"
              aria-label="Kembali ke rute"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
                <path d="M15 5l-7 7 7 7" />
              </svg>
            </Link>
            <div className="min-w-0 flex-1">
              <p className="text-[12px] leading-5 text-mute">
                {longDate(visit.tanggal)}
                {visit.luar_rute && ' · luar rute'}
              </p>
              <h1 className="truncate font-display text-[clamp(20px,4.5vw,30px)] font-extrabold leading-tight tracking-[-0.02em]">
                {visit.outlets?.nama ?? 'Outlet'}
              </h1>
            </div>
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[12px] font-semibold">
            <StatusChip state={state} onDark />
            <span className="flex items-center gap-[6px] rounded-pill bg-white/10 px-[11px] py-[5px] tabular-nums">
              <Icon name="clock" size={14} />
              Check-in {timeWIB(visit.check_in)} ·{' '}
              {visit.check_out ? (
                `${Math.round((Date.parse(visit.check_out) - Date.parse(visit.check_in)) / 60000)} mnt`
              ) : (
                <Elapsed since={visit.check_in} />
              )}
            </span>
            <span className="flex items-center gap-[6px] rounded-pill bg-white/10 px-[11px] py-[5px]">
              <Icon name="pin" size={14} />
              {visit.outlets?.area} · {visit.outlets?.tipe}
              {visit.outlets?.alamat && ` · ${visit.outlets.alamat}`}
            </span>
            {(() => {
              const geo = geoStatus(visit)
              return (
                <span
                  className={`flex items-center gap-[6px] rounded-pill px-[11px] py-[5px] tabular-nums ${geo.warn ? 'bg-sun text-ink' : 'bg-white/10'}`}
                >
                  <Icon name={geo.warn ? 'alert' : 'pin'} size={14} />
                  {geo.warn && visit.jarak_m !== null ? `Jauh: ${geo.text}` : geo.text}
                </span>
              )
            })()}
          </div>
        </div>

        <div className="sheet sm:mt-5">
          <Notice pesan={sp.pesan} />
          <OfflineActive
            user_id={profile.id}
            company={profile.companyCode}
            active={
              visit.check_out
                ? null
                : { id: visit.id, outlet_id: visit.outlet_id, outlet_nama: visit.outlets?.nama ?? 'Outlet', check_in: visit.check_in, has_photo: Boolean(visit.foto_path) }
            }
            products={visit.check_out ? undefined : products.map((p) => ({ ...p, harga: Number(p.harga), promo_pct: Number(p.promo_pct) }))}
          />
          {fotoUrl && (
            <figure className="mt-4 flex items-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element -- signed URL privat, bukan aset statis */}
              <img src={fotoUrl} alt={`Foto toko ${visit.outlets?.nama ?? ''}`} className="size-20 shrink-0 rounded-[12px] object-cover" />
              <figcaption className="min-w-0 flex-1 text-[13px] text-mute">
                Foto toko
                {!visit.check_out && (
                  <div className="mt-2">
                    <PhotoCapture visitId={visit.id} action={uploadPhoto} label="Ganti foto" variant="soft" />
                  </div>
                )}
              </figcaption>
            </figure>
          )}
          {!visit.check_out && !visit.foto_path ? (
            <>
              <div className="panel mt-4 grid gap-3 p-4">
                <p className="text-[15px] font-bold">Ambil foto toko dulu</p>
                <p className="text-[13px] leading-5 text-mute">Foto tampak depan toko, wajib sebelum order atau check-out.</p>
                <PhotoCapture visitId={visit.id} action={uploadPhoto} label="Ambil foto toko" />
              </div>
              <form action={cancelVisit} className="mt-[10px] pb-4">
                <input type="hidden" name="visit_id" value={visit.id} />
                <button className="btn btn-soft w-full">Batalkan check-in</button>
              </form>
            </>
          ) : !visit.check_out ? (
            <>
              <OrderForm visitId={visit.id} products={products} action={checkout} />
              <form action={cancelVisit} className="mt-[10px] pb-4">
                <input type="hidden" name="visit_id" value={visit.id} />
                <button className="btn btn-soft w-full">Batalkan check-in</button>
              </form>
            </>
          ) : (
            <div className="mt-5 pb-4">
              {visit.hasil === 'order' ? (
                <div className="panel px-4 py-1">
                  <table className="table stack">
                    <thead>
                      <tr>
                        <th>Produk</th>
                        <th className="num">Qty</th>
                        <th className="num">Harga</th>
                        <th className="num">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visit.visit_items.map((it) => (
                        <tr key={it.id}>
                          <td data-label="Produk">{it.nama_snapshot}</td>
                          <td data-label="Qty" className="num">{it.qty}</td>
                          <td data-label="Harga" className="num">
                            {rupiah(Number(it.harga_snapshot))}
                            {Number(it.disc_pct) > 0 && <span className="text-[12px] text-yellow"> −{Number(it.disc_pct)}%</span>}
                          </td>
                          <td data-label="Subtotal" className="num">{rupiah(Number(it.subtotal))}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <p className="flex items-baseline justify-between border-t border-line py-3">
                    <span className="text-[14px] text-mute">Total</span>
                    <span className="num font-display text-[28px] font-bold">{rupiah(Number(visit.total))}</span>
                  </p>
                </div>
              ) : (
                <p className="panel px-4 py-3 text-[15px]">
                  <span className="text-mute">Alasan tanpa order: </span>
                  {visit.alasan}
                </p>
              )}
              {visit.catatan && (
                <p className="mt-3 text-[14px]">
                  <span className="text-mute">Catatan: </span>
                  {visit.catatan}
                </p>
              )}
            </div>
          )}
        </div>
      </section>
      <BottomNav activeVisitId={activeVisitId} nama={profile.nama} logout={logout} />
    </>
  )
}

import Link from 'next/link'
import { notFound } from 'next/navigation'
import { BottomNav } from '@/components/BottomNav'
import { Icon, Notice, StatusChip, visitState } from '@/components/ui'
import { requireRole } from '@/lib/auth'
import { longDate, rupiah, timeWIB } from '@/lib/format'
import { createClient } from '@/lib/supabase/server'
import { logout } from '../../../login/actions'
import { cancelVisit, checkout } from './actions'
import { Elapsed, OrderForm, type Product } from './OrderForm'

export const metadata = { title: 'Kunjungan · RuteSales SFA' }

type Visit = {
  id: string
  tanggal: string
  check_in: string
  check_out: string | null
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
    .select('id, tanggal, check_in, check_out, hasil, alasan, catatan, total, luar_rute, outlets(nama, area, tipe, alamat), visit_items(id, nama_snapshot, harga_snapshot, disc_pct, qty, subtotal)')
    .eq('id', id)
    .maybeSingle()
  if (!data) notFound()
  const visit = data as unknown as Visit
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
        <Notice pesan={sp.pesan} />
        <div className="sheet">
          {/* Header ringkas */}
          <div className="flex items-start gap-3">
            <Link href="/rute" className="btn btn-soft w-11 shrink-0 rounded-pill px-0" aria-label="Kembali ke rute">
              ←
            </Link>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] leading-5 text-mute">
                {longDate(visit.tanggal)}
                {visit.luar_rute && ' · luar rute'}
              </p>
              <h1 className="truncate font-display text-[clamp(24px,4.5vw,34px)] font-semibold leading-tight tracking-[-0.01em]">
                {visit.outlets?.nama ?? 'Outlet'}
              </h1>
              <p className="truncate text-[14px] text-mute">
                {visit.outlets?.area} · {visit.outlets?.tipe}
                {visit.outlets?.alamat && ` · ${visit.outlets.alamat}`}
              </p>
            </div>
          </div>

          <dl className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-[14px]">
            <StatusChip state={state} />
            <div className="flex items-center gap-[6px]">
              <dt className="flex items-center gap-1 text-mute">
                <Icon name="pin" size={16} /> Check-in
              </dt>
              <dd className="tabular-nums">{timeWIB(visit.check_in)}</dd>
            </div>
            <div className="flex items-center gap-[6px]">
              <dt className="flex items-center gap-1 text-mute">
                <Icon name="clock" size={16} /> Durasi
              </dt>
              <dd>
                {visit.check_out ? (
                  <span className="tabular-nums">{Math.round((Date.parse(visit.check_out) - Date.parse(visit.check_in)) / 60000)} mnt</span>
                ) : (
                  <Elapsed since={visit.check_in} />
                )}
              </dd>
            </div>
          </dl>

          {!visit.check_out ? (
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
                <div className="rounded-xl border border-line bg-panel2/40 px-4 py-1">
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
                <p className="rounded-xl border border-line px-4 py-3 text-[15px]">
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

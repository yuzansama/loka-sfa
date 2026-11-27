import Link from 'next/link'
import { notFound } from 'next/navigation'
import { Notice, StatusChip, visitState } from '@/components/ui'
import { requireRole } from '@/lib/auth'
import { longDate, rupiah, timeWIB } from '@/lib/format'
import { createClient } from '@/lib/supabase/server'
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
  await requireRole('sales')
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
  if (!visit.check_out) {
    const { data: rows } = await supabase
      .from('products')
      .select('id, sku, nama, harga, promo_pct')
      .eq('aktif', true)
      .order('nama')
    products = ((rows ?? []) as Product[]).map((p) => ({ ...p, harga: Number(p.harga), promo_pct: Number(p.promo_pct) }))
  }

  return (
    <section className="page">
      <Notice pesan={sp.pesan} />
      <p className="mb-1 text-[13px] leading-5 text-mute">
        <Link href="/rute" className="hover:text-ink">
          ← Rute saya
        </Link>{' '}
        · {longDate(visit.tanggal)}
      </p>
      <h1 className="h1">{visit.outlets?.nama ?? 'Outlet'}</h1>
      <p className="mt-2 text-[14px] text-mute">
        {visit.outlets?.area} · {visit.outlets?.tipe}
        {visit.outlets?.alamat && ` · ${visit.outlets.alamat}`}
        {visit.luar_rute && ' · luar rute'}
      </p>

      <dl className="mt-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-[14px]">
        <StatusChip state={state} />
        <div className="flex gap-2">
          <dt className="text-mute">Check-in</dt>
          <dd className="num">{timeWIB(visit.check_in)}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="text-mute">Durasi</dt>
          <dd>
            {visit.check_out ? (
              <span className="num">{Math.round((Date.parse(visit.check_out) - Date.parse(visit.check_in)) / 60000)} mnt</span>
            ) : (
              <Elapsed since={visit.check_in} />
            )}
          </dd>
        </div>
      </dl>

      {!visit.check_out ? (
        <div className="grid max-w-[760px]">
          <OrderForm visitId={visit.id} products={products} action={checkout} />
          <form action={cancelVisit} className="mt-[10px]">
            <input type="hidden" name="visit_id" value={visit.id} />
            <button className="btn btn-soft w-full">Batalkan check-in</button>
          </form>
        </div>
      ) : (
        <div className="mt-[22px] max-w-[760px]">
          {visit.hasil === 'order' ? (
            <div className="panel px-4 py-2">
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
                <span className="num font-display text-[30px] font-bold">{rupiah(Number(visit.total))}</span>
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
    </section>
  )
}

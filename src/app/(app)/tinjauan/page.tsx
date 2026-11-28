import { EmptyState, Notice } from '@/components/ui'
import { requireRole } from '@/lib/auth'
import { longDate, rupiah, timeWIB } from '@/lib/format'
import { lineSubtotal } from '@/lib/kpi'
import { createClient } from '@/lib/supabase/server'
import { resolveReview } from './actions'

export const metadata = { title: 'Tinjauan data offline · RuteSales SFA' }

type Payload = {
  hasil?: 'order' | 'tidak'
  items?: { product_id: string; qty: number }[]
  alasan?: string | null
  catatan?: string | null
  check_out?: string
}
type Review = {
  id: string
  visit_id: string
  outlet_nama: string
  jenis: 'checkout' | 'cancel'
  alasan: string
  payload: Payload
  status: 'menunggu' | 'diterapkan' | 'ditolak'
  created_at: string
  reviewed_at: string | null
  catatan_review: string | null
  sales: { nama: string } | null
  reviewer: { nama: string } | null
}
type ServerVisit = {
  id: string
  check_out: string | null
  hasil: 'order' | 'tidak' | null
  alasan: string | null
  total: number
  visit_items: { nama_snapshot: string; qty: number }[]
}

const STATUS_TEXT = { menunggu: 'Menunggu', diterapkan: 'Diterapkan', ditolak: 'Ditolak' } as const
const dateWIB = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date(iso))
const when = (iso: string) => `${longDate(dateWIB(iso))} ${timeWIB(iso)}`
const SEL =
  'id, visit_id, outlet_nama, jenis, alasan, payload, status, created_at, reviewed_at, catatan_review, ' +
  'sales:profiles!sync_reviews_sales_id_fkey(nama), reviewer:profiles!sync_reviews_reviewed_by_fkey(nama)'

export default async function TinjauanPage({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  await requireRole('supervisor', 'admin')
  const sp = await searchParams
  const supabase = await createClient()
  const [{ data: open }, { data: done }, { data: products }] = await Promise.all([
    supabase.from('sync_reviews').select(SEL).eq('status', 'menunggu').order('created_at'),
    supabase.from('sync_reviews').select(SEL).neq('status', 'menunggu').order('reviewed_at', { ascending: false }).limit(20),
    supabase.from('products').select('id, nama, harga, promo_pct'),
  ])
  const pending = (open ?? []) as unknown as Review[]
  const decided = (done ?? []) as unknown as Review[]
  const prod = new Map((products ?? []).map((p) => [p.id as string, p]))
  const ids = pending.map((r) => r.visit_id)
  const { data: vrows } = ids.length
    ? await supabase.from('visits').select('id, check_out, hasil, alasan, total, visit_items(nama_snapshot, qty)').in('id', ids)
    : { data: [] }
  const server = new Map(((vrows ?? []) as unknown as ServerVisit[]).map((v) => [v.id, v]))

  return (
    <section className="page">
      <Notice pesan={sp.pesan} ok={sp.ok} />
      <h1 className="h1">Tinjauan data offline</h1>
      <p className="mt-2 max-w-2xl text-[14px] leading-6 text-mute">
        Data yang dicatat sales saat offline tapi bentrok dengan data di server (misalnya kunjungan sudah di-check-out).
        <strong> Terapkan</strong> memakai data dari HP, <strong>Tolak</strong> mempertahankan data server. Keputusan dicatat
        dengan nama Anda.
      </p>

      {pending.length === 0 ? (
        <div className="panel mt-5">
          <EmptyState icon="check" title="Tidak ada yang perlu ditinjau" text="Semua data offline sudah masuk tanpa bentrok." />
        </div>
      ) : (
        <ul className="mt-5 grid gap-4">
          {pending.map((r) => {
            const v = server.get(r.visit_id)
            const p = r.payload
            const estimasi = (p.items ?? []).reduce((s, i) => {
              const x = prod.get(i.product_id)
              return s + (x ? lineSubtotal(i.qty, Number(x.harga), Number(x.promo_pct)) : 0)
            }, 0)
            return (
              <li key={r.id} className="panel grid gap-3 p-4">
                <div>
                  <p className="font-display text-[17px] font-extrabold">{r.outlet_nama}</p>
                  <p className="text-[13px] text-mute">
                    {r.sales?.nama ?? 'Sales'} · masuk {when(r.created_at)}
                  </p>
                  <p className="mt-1 text-[14px] font-semibold text-verm">{r.alasan}</p>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="rounded-[12px] bg-panel2 p-3 text-[14px]">
                    <p className="mb-1 text-[12px] font-bold uppercase tracking-wide text-mute">Data di server</p>
                    {!v ? (
                      <p>Kunjungan sudah tidak ada (dibatalkan atau dihapus).</p>
                    ) : (
                      <>
                        <p>
                          {v.hasil === 'order'
                            ? `Order ${rupiah(Number(v.total))}`
                            : v.hasil === 'tidak'
                              ? `Tanpa order: ${v.alasan}`
                              : 'Belum check-out'}
                        </p>
                        {v.visit_items.map((i, k) => (
                          <p key={k} className="text-[13px] text-mute">
                            {i.qty}× {i.nama_snapshot}
                          </p>
                        ))}
                        {v.check_out && <p className="text-[13px] text-mute">Check-out {timeWIB(v.check_out)}</p>}
                      </>
                    )}
                  </div>
                  <div className="rounded-[12px] bg-pale p-3 text-[14px]">
                    <p className="mb-1 text-[12px] font-bold uppercase tracking-wide text-mute">Data dari HP (offline)</p>
                    {r.jenis === 'cancel' ? (
                      <p>Batalkan check-in (hapus kunjungan)</p>
                    ) : (
                      <>
                        <p>{p.hasil === 'order' ? `Order ± ${rupiah(estimasi)} (harga saat ini)` : `Tanpa order: ${p.alasan}`}</p>
                        {(p.items ?? []).map((i, k) => (
                          <p key={k} className="text-[13px] text-mute">
                            {i.qty}× {(prod.get(i.product_id)?.nama as string | undefined) ?? 'Produk tidak dikenal'}
                          </p>
                        ))}
                        {p.catatan && <p className="text-[13px] text-mute">Catatan: {p.catatan}</p>}
                        {p.check_out && <p className="text-[13px] text-mute">Check-out {timeWIB(p.check_out)}</p>}
                      </>
                    )}
                  </div>
                </div>
                <form action={resolveReview} className="grid gap-2 sm:grid-cols-[1fr_auto_auto] sm:items-end">
                  <input type="hidden" name="id" value={r.id} />
                  <label className="label">
                    Catatan (opsional)
                    <input className="input" name="catatan" maxLength={300} placeholder="Alasan keputusan" />
                  </label>
                  <button className="btn btn-primary" name="keputusan" value="terapkan" disabled={!v}>
                    Terapkan
                  </button>
                  <button className="btn btn-soft" name="keputusan" value="tolak">
                    Tolak
                  </button>
                </form>
              </li>
            )
          })}
        </ul>
      )}

      {decided.length > 0 && (
        <>
          <h2 className="h2 mb-2 mt-8">Sudah diputuskan</h2>
          <ul>
            {decided.map((r) => (
              <li key={r.id} className="border-b border-line py-3 text-[14px]">
                <p className="font-semibold">
                  {r.outlet_nama} · {STATUS_TEXT[r.status]}
                </p>
                <p className="text-[13px] text-mute">
                  {r.sales?.nama ?? 'Sales'} · {r.alasan} · oleh {r.reviewer?.nama ?? '–'}
                  {r.reviewed_at ? `, ${when(r.reviewed_at)}` : ''}
                  {r.catatan_review ? ` · “${r.catatan_review}”` : ''}
                </p>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  )
}

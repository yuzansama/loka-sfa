import { EmptyState, Notice } from '@/components/ui'
import { requireRole } from '@/lib/auth'
import { HARI, longDate, rupiah, timeWIB } from '@/lib/format'
import { lineSubtotal } from '@/lib/kpi'
import { jarakText, meters } from '@/lib/route'
import { createClient } from '@/lib/supabase/server'
import { resolveReview, tinjauOutlet } from './actions'

export const metadata = { title: 'Tinjauan · RuteSales SFA' }

type Req = {
  id: string
  nama: string
  tipe: string
  area: string
  alamat: string | null
  lat: number
  lng: number
  gps_akurasi_m: number | null
  foto_path: string | null
  pemilik_nama: string | null
  pemilik_hp: string | null
  diajukan_oleh: string | null
  diajukan_at: string
  pengaju: { nama: string } | null
}
const HARI_URUT = [1, 2, 3, 4, 5, 6, 0]
const DEKAT_M = 50 // radius cek duplikat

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
  const [{ data: open }, { data: done }, { data: products }, { data: reqRows }, { data: salesList }, { data: known }] = await Promise.all([
    supabase.from('sync_reviews').select(SEL).eq('status', 'menunggu').order('created_at'),
    supabase.from('sync_reviews').select(SEL).neq('status', 'menunggu').order('reviewed_at', { ascending: false }).limit(20),
    supabase.from('products').select('id, nama, harga, promo_pct'),
    supabase
      .from('outlets')
      .select('id, nama, tipe, area, alamat, lat, lng, gps_akurasi_m, foto_path, pemilik_nama, pemilik_hp, diajukan_oleh, diajukan_at, pengaju:profiles!outlets_diajukan_oleh_fkey(nama)')
      .eq('status', 'diajukan')
      .order('diajukan_at'),
    supabase.from('profiles').select('id, nama').eq('role', 'sales').eq('aktif', true).order('nama'),
    // Outlet lain (aktif & pengajuan) untuk cek duplikat dalam radius 50 m.
    supabase.from('outlets').select('id, nama, kode, lat, lng, status').neq('status', 'ditolak').not('lat', 'is', null),
  ])
  const requests = (reqRows ?? []) as unknown as Req[]
  const { data: signed } = requests.some((r) => r.foto_path)
    ? await supabase.storage.from('outlet-photos').createSignedUrls(requests.flatMap((r) => (r.foto_path ? [r.foto_path] : [])), 3600)
    : { data: [] }
  const fotoUrl = new Map((signed ?? []).map((x) => [x.path, x.signedUrl]))
  const nearby = (r: Req) =>
    (known ?? [])
      .filter((o) => o.id !== r.id)
      .map((o) => ({ ...o, d: meters(r, { lat: o.lat as number, lng: o.lng as number }) }))
      .filter((o) => o.d <= DEKAT_M)
      .sort((a, b) => a.d - b.d)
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
      <h1 className="h1">Tinjauan</h1>

      <h2 className="h2 mb-2 mt-6">Toko baru dari sales</h2>
      {requests.length === 0 ? (
        <div className="panel">
          <EmptyState icon="store" title="Tidak ada pengajuan toko baru" text="Toko yang didaftarkan sales di lapangan muncul di sini." />
        </div>
      ) : (
        <ul className="grid gap-4">
          {requests.map((r) => {
            const dup = nearby(r)
            const url = r.foto_path ? fotoUrl.get(r.foto_path) : undefined
            return (
              <li key={r.id} className="panel grid gap-4 p-4 sm:grid-cols-[220px_1fr]">
                {url ? (
                  // eslint-disable-next-line @next/next/no-img-element -- signed URL privat, sekali pakai
                  <img src={url} alt={`Foto ${r.nama}`} className="aspect-[4/3] w-full rounded-[12px] object-cover" />
                ) : (
                  <div className="grid aspect-[4/3] place-items-center rounded-[12px] bg-panel2 text-[13px] text-mute">Tanpa foto</div>
                )}
                <div className="grid gap-3">
                  <div>
                    <p className="font-display text-[17px] font-extrabold">{r.nama}</p>
                    <p className="text-[13px] text-mute">
                      {r.tipe} · {r.area}
                      {r.alamat ? ` · ${r.alamat}` : ''}
                    </p>
                    <p className="text-[13px] text-mute">
                      Diajukan {r.pengaju?.nama ?? 'sales'} · {when(r.diajukan_at)}
                    </p>
                    <p className="text-[13px] text-mute tabular-nums">
                      GPS {r.lat.toFixed(6)}, {r.lng.toFixed(6)}
                      {r.gps_akurasi_m !== null ? ` (± ${Math.round(r.gps_akurasi_m)} m)` : ''} ·{' '}
                      <a
                        href={`https://www.google.com/maps/search/?api=1&query=${r.lat},${r.lng}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-semibold text-blue underline"
                      >
                        Lihat di peta
                      </a>
                    </p>
                    {(r.pemilik_nama || r.pemilik_hp) && (
                      <p className="text-[13px]">Pemilik: {[r.pemilik_nama, r.pemilik_hp].filter(Boolean).join(' · ')}</p>
                    )}
                    {dup.length > 0 && (
                      <p role="alert" className="mt-1 text-[13px] font-semibold text-verm">
                        Mungkin dobel:{' '}
                        {dup
                          .map((o) => `${o.nama}${o.kode ? ` (${o.kode})` : ''} ± ${jarakText(o.d)}${o.status === 'diajukan' ? ', juga pengajuan' : ''}`)
                          .join('; ')}
                      </p>
                    )}
                  </div>
                  <form action={tinjauOutlet} className="grid gap-2 sm:grid-cols-2">
                    <input type="hidden" name="id" value={r.id} />
                    <label className="label">
                      Kode outlet (opsional)
                      <input className="input" name="kode" maxLength={30} placeholder="OT-009" />
                    </label>
                    <label className="label">
                      Area
                      <input className="input" name="area" maxLength={60} defaultValue={r.area} />
                    </label>
                    <label className="label sm:col-span-2">
                      Sales penanggung jawab
                      <select className="input" name="sales_id" defaultValue={r.diajukan_oleh ?? ''}>
                        <option value="">Pilih sales…</option>
                        {(salesList ?? []).map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.nama}
                          </option>
                        ))}
                      </select>
                    </label>
                    <fieldset className="sm:col-span-2">
                      <legend className="mb-[6px] text-[13px] text-mute">Hari kunjungan</legend>
                      <div className="flex flex-wrap gap-[6px]">
                        {HARI_URUT.map((d) => (
                          <label
                            key={d}
                            className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-line bg-panel2 px-3 text-[14px] has-[:checked]:border-blue"
                          >
                            <input type="checkbox" name="hari" value={d} className="size-[13px] accent-blue" />
                            {HARI[d]}
                          </label>
                        ))}
                      </div>
                    </fieldset>
                    <label className="label sm:col-span-2">
                      Catatan (wajib kalau ditolak)
                      <input className="input" name="catatan" maxLength={300} placeholder="Mis. toko sudah terdaftar sebagai OT-004" />
                    </label>
                    <div className="flex gap-2 sm:col-span-2">
                      <button className="btn btn-primary" name="keputusan" value="setujui">
                        Setujui
                      </button>
                      <button className="btn btn-soft" name="keputusan" value="tolak">
                        Tolak
                      </button>
                    </div>
                  </form>
                </div>
              </li>
            )
          })}
        </ul>
      )}

      <h2 className="h2 mb-0 mt-8">Data offline yang bentrok</h2>
      <p className="mt-2 max-w-2xl text-[14px] leading-6 text-mute">
        Data yang dicatat sales saat offline tapi bentrok dengan data di server (misalnya kunjungan sudah di-check-out).
        <strong> Terapkan</strong> memakai data dari HP, <strong>Tolak</strong> mempertahankan data server. Keputusan dicatat
        dengan nama Anda.
      </p>

      {pending.length === 0 ? (
        <div className="panel mt-4">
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

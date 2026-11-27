'use client'

import { useEffect, useState } from 'react'
import { EmptyState, Icon } from '@/components/ui'
import { ALASAN, rupiah } from '@/lib/format'
import { lineSubtotal } from '@/lib/kpi'

export type Product = { id: string; sku: string; nama: string; harga: number; promo_pct: number }

/** Durasi kunjungan berjalan, diperbarui tiap 15 detik. */
export function Elapsed({ since }: { since: string }) {
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    const tick = () => setNow(Date.now())
    tick()
    const t = setInterval(tick, 15000)
    return () => clearInterval(t)
  }, [])
  if (now === null) return <span>–</span>
  return <span className="num">{Math.max(0, Math.floor((now - Date.parse(since)) / 60000))} mnt</span>
}

export function OrderForm({
  visitId,
  products,
  action,
}: {
  visitId: string
  products: Product[]
  action: (fd: FormData) => Promise<void>
}) {
  const [qty, setQty] = useState<Record<string, number>>({})
  const [alasan, setAlasan] = useState('')
  const [catatan, setCatatan] = useState('')

  const set = (id: string, n: number) => setQty((q) => ({ ...q, [id]: Math.max(0, Math.min(9999, n || 0)) }))
  // Hanya tampilan; server menghitung ulang dari harga di database.
  const total = products.reduce((s, p) => s + lineSubtotal(qty[p.id] ?? 0, p.harga, p.promo_pct), 0)
  const items = Object.entries(qty)
    .filter(([, n]) => n > 0)
    .map(([product_id, n]) => ({ product_id, qty: n }))
  const jumlah = items.reduce((s, it) => s + it.qty, 0)

  return (
    <form action={action} className="mt-5 grid gap-4">
      <input type="hidden" name="visit_id" value={visitId} />
      <input type="hidden" name="items" value={JSON.stringify(items)} />

      <div className="rounded-xl border border-line bg-panel2/40 px-3 py-1 sm:px-4">
        <h2 className="flex items-center gap-2 pb-1 pt-3 text-[13px] font-medium uppercase tracking-[0.06em] text-mute">
          <Icon name="store" size={16} /> Produk
        </h2>
        {products.length === 0 ? (
          <EmptyState icon="inbox" title="Belum ada produk aktif" text="Minta admin menambah produk di Master data." />
        ) : (
          <ul>
            {products.map((p, i) => {
              const n = qty[p.id] ?? 0
              return (
                <li
                  key={p.id}
                  style={{ '--i': i } as React.CSSProperties}
                  className={`rise -mx-2 grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2 rounded-lg border-b border-line px-2 py-3 transition-colors last:border-0 sm:grid-cols-[1fr_auto_120px] ${
                    n > 0 ? 'bg-blue/[0.07]' : ''
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-[16px] font-semibold">{p.nama}</p>
                    <p className="flex flex-wrap items-center gap-x-2 text-[13px] text-mute">
                      <span className="tabular-nums">
                        {p.sku} · {rupiah(p.harga)}
                      </span>
                      {p.promo_pct > 0 && (
                        <span className="rounded-pill border border-yellow px-[7px] text-[12px] font-semibold text-yellow">
                          Promo {p.promo_pct}%
                        </span>
                      )}
                    </p>
                  </div>
                  <div className="flex items-center gap-1" role="group" aria-label={`Jumlah ${p.nama}`}>
                    <button
                      type="button"
                      className="btn btn-ghost w-11 rounded-pill px-0"
                      onClick={() => set(p.id, n - 1)}
                      aria-label="Kurangi"
                      disabled={n === 0}
                    >
                      −
                    </button>
                    <input
                      className="input num w-[56px] px-1 text-center"
                      inputMode="numeric"
                      value={n}
                      onChange={(e) => set(p.id, parseInt(e.target.value.replace(/\D/g, ''), 10))}
                      // Enter di qty tidak boleh langsung check-out (submit implisit = tombol pertama)
                      onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
                      aria-label={`Qty ${p.nama}`}
                    />
                    <button type="button" className="btn btn-ghost w-11 rounded-pill px-0" onClick={() => set(p.id, n + 1)} aria-label="Tambah">
                      +
                    </button>
                  </div>
                  <p className="num col-span-2 text-[15px] sm:col-span-1">
                    {n > 0 ? rupiah(lineSubtotal(n, p.harga, p.promo_pct)) : <span className="text-mute">–</span>}
                  </p>
                </li>
              )
            })}
          </ul>
        )}
      </div>

      <label className="label">
        Catatan kunjungan (opsional)
        <textarea
          className="input"
          name="catatan"
          maxLength={300}
          value={catatan}
          onChange={(e) => setCatatan(e.target.value)}
          placeholder="Mis. minta kirim besok pagi"
        />
        <span className="num text-[12px]">{catatan.length}/300</span>
      </label>

      {/* Bar total + simpan: menempel di bawah layar */}
      <div className="sheet-bar">
        <div className="min-w-0 flex-1">
          <p className="text-[12px] text-mute">
            Total · <span className="tabular-nums">{jumlah}</span> item
          </p>
          <p className="truncate font-display text-[20px] font-bold leading-tight tabular-nums sm:text-[26px]">{rupiah(total)}</p>
        </div>
        <button
          className="btn btn-primary shrink-0 px-4 max-[399px]:px-3 max-[399px]:text-[15px]"
          name="hasil"
          value="order"
          disabled={total <= 0}
        >
          <span aria-hidden="true">✓</span>
          <span className="max-[399px]:hidden">Simpan order &amp; check-out</span>
          <span className="min-[400px]:hidden">Simpan &amp; check-out</span>
        </button>
      </div>

      <div className="grid gap-3 rounded-xl border border-line p-4">
        <label className="label">
          Tanpa order? Pilih alasan
          <select className="input" name="alasan" value={alasan} onChange={(e) => setAlasan(e.target.value)}>
            <option value="">Pilih alasan…</option>
            {ALASAN.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
        </label>
        <button className="btn btn-warn w-full" name="hasil" value="tidak" disabled={!alasan}>
          <span aria-hidden="true">✕</span> Check-out tanpa order
        </button>
      </div>
    </form>
  )
}

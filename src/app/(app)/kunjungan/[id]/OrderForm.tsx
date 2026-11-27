'use client'

import { useEffect, useState } from 'react'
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

  return (
    <form action={action} className="mt-[22px] grid gap-[18px]">
      <input type="hidden" name="visit_id" value={visitId} />
      <input type="hidden" name="items" value={JSON.stringify(items)} />

      <div className="panel px-4 py-2">
        <h2 className="sr-only">Produk</h2>
        <ul>
          {products.map((p) => {
            const n = qty[p.id] ?? 0
            return (
              <li
                key={p.id}
                className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 border-b border-line py-3 last:border-0 sm:grid-cols-[1fr_auto_120px]"
              >
                <div className="min-w-0">
                  <p className="text-[16px] font-semibold">{p.nama}</p>
                  <p className="flex flex-wrap items-center gap-x-2 text-[13px] text-mute">
                    {p.sku} · {rupiah(p.harga)}
                    {p.promo_pct > 0 && (
                      <span className="rounded-sm border border-yellow px-[6px] text-[12px] font-semibold text-yellow">
                        Promo {p.promo_pct}%
                      </span>
                    )}
                  </p>
                </div>
                <div className="flex items-center gap-1" role="group" aria-label={`Jumlah ${p.nama}`}>
                  <button type="button" className="btn btn-ghost w-11 px-0" onClick={() => set(p.id, n - 1)} aria-label="Kurangi" disabled={n === 0}>
                    −
                  </button>
                  <input
                    className="input num w-[64px] px-2 text-center"
                    inputMode="numeric"
                    value={n}
                    onChange={(e) => set(p.id, parseInt(e.target.value.replace(/\D/g, ''), 10))}
                    // Enter di qty tidak boleh langsung check-out (submit implisit = tombol pertama)
                    onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
                    aria-label={`Qty ${p.nama}`}
                  />
                  <button type="button" className="btn btn-ghost w-11 px-0" onClick={() => set(p.id, n + 1)} aria-label="Tambah">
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
        <p className="flex items-baseline justify-between border-t border-line py-3">
          <span className="text-[14px] text-mute">Total</span>
          <span className="num font-display text-[30px] font-bold">{rupiah(total)}</span>
        </p>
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

      <button className="btn btn-primary w-full" name="hasil" value="order" disabled={total <= 0}>
        <span aria-hidden="true">✓</span> Simpan order &amp; check-out
      </button>

      <div className="panel grid gap-3 p-4">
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

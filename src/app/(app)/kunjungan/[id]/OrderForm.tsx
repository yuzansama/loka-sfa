'use client'

import { useEffect, useState } from 'react'
import { EmptyState } from '@/components/ui'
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
    // grid-cols-1 (= minmax(0, 1fr)): tanpa ini nama produk panjang + stepper melebarkan form melewati layar HP.
    <form action={action} className="needs-sync-free grid grid-cols-1 gap-4">
      <input type="hidden" name="visit_id" value={visitId} />
      <input type="hidden" name="items" value={JSON.stringify(items)} />

      <div>
        <h2 className="mb-[10px] font-display text-[18px] font-extrabold">Ambil order</h2>
        {products.length === 0 ? (
          <div className="panel">
            <EmptyState icon="inbox" title="Belum ada produk aktif" text="Minta admin menambah produk di Master data." />
          </div>
        ) : (
          <ul className="grid grid-cols-1 gap-[10px]">
            {products.map((p, i) => {
              const n = qty[p.id] ?? 0
              return (
                <li key={p.id} style={{ '--i': i } as React.CSSProperties} className="prod rise" data-picked={n > 0 ? '' : undefined}>
                  <div className="min-w-0">
                    <p className="text-[15px] font-bold">{p.nama}</p>
                    <p className="mt-[2px] flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-mute">
                      <span className="tabular-nums">
                        {p.sku} · {rupiah(p.harga)}
                      </span>
                      {p.promo_pct > 0 && (
                        <span className="rounded-md bg-sun2 px-[7px] text-[11px] font-extrabold text-ink">PROMO {p.promo_pct}%</span>
                      )}
                    </p>
                    {n > 0 && (
                      <p className="mt-[6px] text-[14px] font-extrabold tabular-nums text-deep">
                        {rupiah(lineSubtotal(n, p.harga, p.promo_pct))}
                      </p>
                    )}
                  </div>
                  {n === 0 ? (
                    <button type="button" className="btn btn-ghost border-[1.5px] border-blue px-4 text-[14px] text-blue" onClick={() => set(p.id, 1)}>
                      + Tambah
                    </button>
                  ) : (
                    <div className="stepper" role="group" aria-label={`Jumlah ${p.nama}`}>
                      <button type="button" className="dec" onClick={() => set(p.id, n - 1)} aria-label="Kurangi">
                        −
                      </button>
                      <input
                        inputMode="numeric"
                        value={n}
                        onChange={(e) => set(p.id, parseInt(e.target.value.replace(/\D/g, ''), 10))}
                        // Enter di qty tidak boleh langsung check-out (submit implisit = tombol pertama)
                        onKeyDown={(e) => e.key === 'Enter' && e.preventDefault()}
                        aria-label={`Qty ${p.nama}`}
                      />
                      <button type="button" className="inc" onClick={() => set(p.id, n + 1)} aria-label="Tambah">
                        +
                      </button>
                    </div>
                  )}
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
          className="btn btn-primary shrink-0 px-4 max-[439px]:px-3 max-[439px]:text-[15px]"
          name="hasil"
          value="order"
          disabled={total <= 0}
        >
          <span aria-hidden="true">✓</span>
          <span className="max-[439px]:hidden">Simpan order &amp; check-out</span>
          <span className="min-[440px]:hidden">Simpan &amp; check-out</span>
        </button>
      </div>

      <details className="no-order panel px-4 py-1">
        <summary className="flex min-h-11 items-center justify-center text-[14px] font-bold text-verm">
          Tidak ada order? Check-out dengan alasan
        </summary>
        <div className="grid gap-3 pb-4 pt-2">
          <label className="label">
            Alasan tanpa order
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
      </details>
    </form>
  )
}

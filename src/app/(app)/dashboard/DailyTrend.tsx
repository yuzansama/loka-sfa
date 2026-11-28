import { rupiah } from '@/lib/format'

export type DayPoint = { tanggal: string; penjualan: number; order: number; kunjungan: number }

const short = (iso: string) => new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`))
const compact = (n: number) => (n >= 1e6 ? `Rp ${(n / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 })} jt` : rupiah(n))

/**
 * Tren penjualan harian: satu seri, kolom biru Loka, ujung atas membulat 4px, celah 2px antar kolom.
 * Tiap kolom punya tooltip (hover / fokus) dan semua angka tersedia sebagai tabel.
 */
export function DailyTrend({ points }: { points: DayPoint[] }) {
  const max = Math.max(...points.map((p) => p.penjualan), 0)
  const best = points.reduce<DayPoint | null>((b, p) => (!b || p.penjualan > b.penjualan ? p : b), null)
  const every = Math.ceil(points.length / 8) // label sumbu-x secukupnya, tidak bertumpuk

  return (
    <figure className="panel grid gap-3 p-4">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-[14px] font-semibold text-mute">Penjualan per hari</span>
        {best && best.penjualan > 0 && (
          <span className="text-[13px] text-mute">
            Tertinggi {short(best.tanggal)}: <strong className="text-ink">{rupiah(best.penjualan)}</strong>
          </span>
        )}
      </figcaption>
      <div className="grid grid-cols-[auto_1fr] gap-2">
        <div className="flex flex-col justify-between whitespace-nowrap text-right text-[11px] tabular-nums text-mute" aria-hidden="true">
          <span>{compact(max)}</span>
          <span>0</span>
        </div>
        <div
          className="trend relative flex h-40 items-end gap-[2px] border-b border-line"
          role="img"
          aria-label={`Penjualan per hari, ${points.length} hari. Tertinggi ${best ? `${short(best.tanggal)} ${rupiah(best.penjualan)}` : '-'}. Rincian ada di tabel di bawah grafik.`}
        >
          {points.map((p, i) => (
            <div key={p.tanggal} className="trend-col group relative flex h-full flex-1 items-end" tabIndex={0}>
              <span
                className="block w-full rounded-t-[4px] bg-blue transition-opacity group-hover:opacity-80"
                style={{ height: max ? `${Math.max((p.penjualan / max) * 100, p.penjualan ? 2 : 0)}%` : 0 }}
              />
              <span role="tooltip" className={`trend-tip ${i >= points.length / 2 ? 'trend-tip-end' : 'trend-tip-start'}`}>
                <strong>{short(p.tanggal)}</strong>
                <br />
                {rupiah(p.penjualan)}
                <br />
                {p.order} order · {p.kunjungan} kunjungan
              </span>
            </div>
          ))}
        </div>
        <span />
        <div className="flex gap-[2px] text-[11px] text-mute" aria-hidden="true">
          {points.map((p, i) => (
            <span key={p.tanggal} className="flex-1 overflow-visible whitespace-nowrap text-center">
              {i % every === 0 ? short(p.tanggal) : ''}
            </span>
          ))}
        </div>
      </div>
      <details className="text-[13px]">
        <summary className="cursor-pointer font-semibold text-blue">Lihat sebagai tabel</summary>
        <table className="table mt-2">
          <thead>
            <tr>
              <th>Tanggal</th>
              <th className="num">Kunjungan</th>
              <th className="num">Order</th>
              <th className="num">Penjualan</th>
            </tr>
          </thead>
          <tbody>
            {points.map((p) => (
              <tr key={p.tanggal}>
                <td>{short(p.tanggal)}</td>
                <td className="num">{p.kunjungan}</td>
                <td className="num">{p.order}</td>
                <td className="num">{rupiah(p.penjualan)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  )
}

/** Tren mini per salesman (kolom harian kecil, satu warna). Angka lengkap ada di tabel per salesman. */
export function Sparkline({ values, label }: { values: number[]; label: string }) {
  const max = Math.max(...values, 0)
  return (
    <span className="flex h-6 w-24 items-end gap-px" role="img" aria-label={label}>
      {values.map((v, i) => (
        <span
          key={i}
          className="block flex-1 rounded-t-[2px] bg-blue"
          style={{ height: max ? `${Math.max((v / max) * 100, v ? 8 : 0)}%` : 0, opacity: v ? 1 : 0.15, minHeight: v ? undefined : 2 }}
        />
      ))}
    </span>
  )
}

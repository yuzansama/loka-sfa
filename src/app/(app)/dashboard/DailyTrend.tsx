import { rupiah } from '@/lib/format'

export type DayPoint = { tanggal: string; penjualan: number; order: number; kunjungan: number }

const fmt = (iso: string, opts: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('id-ID', { ...opts, timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`))
const short = (iso: string) => fmt(iso, { day: 'numeric', month: 'short' })
const compact = (n: number) =>
  n >= 1e6 ? `${(n / 1e6).toLocaleString('id-ID', { maximumFractionDigits: 1 })} jt` : n >= 1e3 ? `${Math.round(n / 1e3)} rb` : String(n)

/** Batas atas sumbu yang "bulat" (1; 1,2; 1,5; 2; 2,5; 3; 4; 5; 6; 8 × 10^n) supaya garis bantu mudah dibaca. */
function niceMax(v: number) {
  if (v <= 0) return 0
  const p = 10 ** Math.floor(Math.log10(v))
  return [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((m) => m * p).find((m) => m >= v)!
}

/**
 * Tren penjualan harian: satu seri, kolom biru Loka di atas garis bantu (0, ½, maks).
 * Ujung atas membulat 4px, celah 2px antar kolom. Tiap kolom punya tooltip (hover / fokus)
 * dan semua angka tersedia sebagai tabel.
 */
export function DailyTrend({ points }: { points: DayPoint[] }) {
  const top = niceMax(Math.max(...points.map((p) => p.penjualan), 0))
  const best = points.reduce<DayPoint | null>((b, p) => (!b || p.penjualan > b.penjualan ? p : b), null)
  const short7 = points.length <= 10 // rentang pendek: label cukup angka tanggal
  const every = short7 ? 1 : Math.ceil(points.length / 6) // label sumbu-x tidak pernah bertumpuk
  const month = `${fmt(points[0].tanggal, { month: 'long' })}${points[0].tanggal.slice(0, 7) !== points.at(-1)!.tanggal.slice(0, 7) ? ` – ${fmt(points.at(-1)!.tanggal, { month: 'long' })}` : ''}`

  return (
    <figure className="panel grid gap-3 p-4">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-[14px] font-semibold text-mute">Penjualan per hari{short7 ? ` · ${month}` : ''}</span>
        {best && best.penjualan > 0 && (
          <span className="text-[13px] text-mute">
            Tertinggi {short(best.tanggal)}: <strong className="text-ink">{rupiah(best.penjualan)}</strong>
          </span>
        )}
      </figcaption>

      <div className="grid grid-cols-[auto_1fr] gap-x-2">
        {/* Label sumbu-y sejajar garis bantu. */}
        <div className="relative w-12 text-right text-[11px] tabular-nums text-mute" aria-hidden="true">
          {[1, 0.5, 0].map((f) => (
            <span key={f} className="absolute right-0 -translate-y-1/2 whitespace-nowrap" style={{ top: `${(1 - f) * 100}%` }}>
              {compact(top * f)}
            </span>
          ))}
        </div>
        <div
          className="relative h-44"
          role="img"
          aria-label={`Penjualan per hari, ${points.length} hari. Tertinggi ${best ? `${short(best.tanggal)} ${rupiah(best.penjualan)}` : '-'}. Rincian ada di tabel di bawah grafik.`}
        >
          {[0, 0.5, 1].map((f) => (
            <span
              key={f}
              aria-hidden="true"
              className={`absolute inset-x-0 border-t ${f === 1 ? 'border-line' : 'border-dashed border-line/70'}`}
              style={{ top: `${f * 100}%` }}
            />
          ))}
          <div className="trend absolute inset-0 flex items-end gap-[2px]">
            {points.map((p, i) => (
              <div key={p.tanggal} className="trend-col group relative flex h-full min-w-0 flex-1 items-end" tabIndex={0}>
                <span
                  className="block w-full rounded-t-[4px] bg-blue transition-opacity group-hover:opacity-80"
                  style={{ height: top ? `${Math.max((p.penjualan / top) * 100, p.penjualan ? 1.5 : 0)}%` : 0 }}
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
        </div>
        <span />
        <div className="mt-1 flex gap-[2px] text-[11px] tabular-nums text-mute" aria-hidden="true">
          {points.map((p, i) => (
            <span key={p.tanggal} className="min-w-0 flex-1 overflow-visible whitespace-nowrap text-center">
              {i % every === 0 ? (short7 ? Number(p.tanggal.slice(8)) : short(p.tanggal)) : ''}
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

/** Tren mini per salesman: kolom harian kecil di atas satu garis dasar. Angka lengkap ada di tabel. */
export function Sparkline({ values, label }: { values: number[]; label: string }) {
  const max = Math.max(...values, 0)
  return (
    <span className="relative flex h-7 w-24 items-end gap-px border-b border-line" role="img" aria-label={label}>
      {values.map((v, i) => (
        <span
          key={i}
          className="block min-w-0 flex-1 rounded-t-[2px] bg-blue"
          style={{ height: max && v ? `${Math.max((v / max) * 100, 8)}%` : 0 }}
        />
      ))}
    </span>
  )
}

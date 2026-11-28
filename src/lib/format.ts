export const TZ = 'Asia/Jakarta'

/** Tanggal hari ini di WIB, format YYYY-MM-DD. */
export const todayWIB = () => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date())

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/
/** Tanggal dari query string, jatuh ke hari ini (WIB) kalau tidak valid. */
export const pickDate = (v: string | string[] | undefined) =>
  typeof v === 'string' && ISO_DATE.test(v) && !Number.isNaN(Date.parse(v)) ? v : todayWIB()

const asUTC = (iso: string) => {
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}

/** Hari-ke (0=Minggu … 6=Sabtu) dari tanggal kalender. */
export const dayOfWeek = (iso: string) => asUTC(iso).getUTCDay()

/** "Jumat, 27 November 2026" */
export const longDate = (iso: string) =>
  new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(asUTC(iso))

/** Jam WIB "10:30" dari timestamp. */
export const timeWIB = (ts: string) =>
  new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ })
    .format(new Date(ts))
    .replace('.', ':')

/** Sapaan sesuai jam WIB sekarang. */
export function greetingWIB(now = new Date()) {
  const h = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: TZ }).format(now))
  return h < 4 ? 'Malam' : h < 11 ? 'Pagi' : h < 15 ? 'Siang' : h < 18 ? 'Sore' : 'Malam'
}

const rp = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 })
export const rupiah = (n: number) => `Rp ${rp.format(Math.round(n))}`

export const HARI = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'] as const

export const ALASAN = [
  'Stok masih banyak',
  'Toko tutup',
  'Pemilik tidak ada',
  'Harga kurang cocok',
  'Sudah order ke distributor lain',
  'Lainnya',
] as const

export const TIPE_OUTLET = ['Toko kelontong', 'Minimarket', 'Grosir', 'Warung'] as const

/** Radius check-in yang dianggap "di outlet" (HANDOVER bagian 7). Lebih jauh: peringatan, tetap boleh. */
export const RADIUS_M = 150

/** Keterangan lokasi check-in untuk ditampilkan. warn = perlu perhatian supervisor. */
export function geoStatus(v: { check_in_lat: number | null; jarak_m: number | null }): { warn: boolean; text: string } {
  if (v.check_in_lat === null) return { warn: true, text: 'Tanpa lokasi GPS' }
  if (v.jarak_m === null) return { warn: false, text: 'Titik outlet belum diset' }
  const jarak = v.jarak_m >= 1000 ? `${(v.jarak_m / 1000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} km` : `${v.jarak_m} m`
  return { warn: v.jarak_m > RADIUS_M, text: `${jarak} dari outlet` }
}

export const PERIODE = { hari: 'Hari ini', minggu: '7 hari', bulan: 'Bulan ini' } as const
export type Periode = keyof typeof PERIODE
export const pickPeriode = (v: string | string[] | undefined): Periode =>
  typeof v === 'string' && v in PERIODE ? (v as Periode) : 'hari'

const isoOf = (d: Date) => d.toISOString().slice(0, 10)

/** Rentang laporan yang berakhir di `tanggal`: hari itu, 7 hari terakhir, atau sejak tanggal 1 bulan itu. */
export function rangeOf(periode: Periode, tanggal: string): { dari: string; sampai: string } {
  if (periode === 'hari') return { dari: tanggal, sampai: tanggal }
  const end = asUTC(tanggal)
  const start =
    periode === 'minggu' ? new Date(end.getTime() - 6 * 864e5) : new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), 1))
  return { dari: isoOf(start), sampai: tanggal }
}

/** Semua tanggal (YYYY-MM-DD) dari `dari` sampai `sampai`, inklusif. */
export function datesBetween(dari: string, sampai: string): string[] {
  const out: string[] = []
  for (let t = asUTC(dari).getTime(); t <= asUTC(sampai).getTime(); t += 864e5) out.push(isoOf(new Date(t)))
  return out
}

/** "1–28 November 2026" / "26 Nov – 2 Des 2026" */
export function rangeLabel(dari: string, sampai: string) {
  if (dari === sampai) return longDate(dari)
  const f = (iso: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('id-ID', { ...opts, timeZone: 'UTC' }).format(asUTC(iso))
  const sameMonth = dari.slice(0, 7) === sampai.slice(0, 7)
  return sameMonth
    ? `${f(dari, { day: 'numeric' })}–${f(sampai, { day: 'numeric', month: 'long', year: 'numeric' })}`
    : `${f(dari, { day: 'numeric', month: 'short' })} – ${f(sampai, { day: 'numeric', month: 'short', year: 'numeric' })}`
}

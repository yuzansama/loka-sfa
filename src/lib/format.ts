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

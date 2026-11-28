import type { LocalVisit, SnapDone } from './store'

/**
 * Kunjungan hari ini untuk mode offline: kunjungan lokal (belum batal) ditambah kunjungan yang sudah selesai
 * di server, supaya outlet yang sudah dikunjungi tidak ditawari check-in ulang (ACK D-06).
 * Kunjungan lokal untuk outlet yang sama tetap menang. `dateOf` mengubah waktu ISO ke tanggal WIB.
 */
export function visitsToday(local: LocalVisit[], done: SnapDone[] | undefined, today: string, dateOf: (iso: string) => string): LocalVisit[] {
  const mine = local.filter((v) => v.status !== 'batal' && dateOf(v.check_in) === today)
  const server: LocalVisit[] = (done ?? [])
    .filter((d) => dateOf(d.check_in) === today && !mine.some((v) => v.id === d.id || v.outlet_id === d.outlet_id))
    .map((d) => ({
      id: d.id,
      outlet_id: d.outlet_id,
      outlet_nama: d.outlet_nama,
      check_in: d.check_in,
      has_photo: true,
      status: 'selesai',
      hasil: d.hasil ?? 'tidak',
      estimasi: d.hasil === 'order' ? d.total : undefined,
    }))
  return [...mine, ...server]
}

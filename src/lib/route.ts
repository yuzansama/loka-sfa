// Urutan kunjungan yang disarankan: tetangga terdekat dari titik awal, lalu diperbaiki 2-opt.
// Jarak garis lurus (haversine): cukup untuk mengurutkan outlet dalam satu kota, tanpa API berbayar.
// ponytail: O(n³) di 2-opt; aman untuk rute harian (puluhan outlet). Ratusan → batasi iterasi atau pakai API routing.

export type Pt = { lat: number; lng: number }
type Located = { lat: number | null; lng: number | null }

/** Jarak great-circle dalam meter (rumus sama dengan distance_m di database). */
export function meters(a: Pt, b: Pt) {
  const r = (d: number) => (d * Math.PI) / 180
  const h = Math.sin(r(b.lat - a.lat) / 2) ** 2 + Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2
  return 2 * 6371000 * Math.asin(Math.sqrt(h))
}

const hasPt = <T extends Located>(x: T): x is T & Pt => x.lat !== null && x.lng !== null

/** Panjang lintasan terbuka start → p[0] → … → p[n-1] (start opsional). */
function pathLength(start: Pt | null, p: Pt[]) {
  let d = start && p.length ? meters(start, p[0]) : 0
  for (let i = 1; i < p.length; i++) d += meters(p[i - 1], p[i])
  return d
}

/**
 * Urutkan item yang punya koordinat menjadi lintasan pendek mulai dari `start`
 * (atau dari item pertama kalau `start` kosong). Item tanpa koordinat ditaruh di akhir, urutan aslinya.
 * `legs[i]` = jarak (m) dari titik sebelumnya ke item i; null kalau tidak bisa dihitung.
 */
export function planRoute<T extends Located>(start: Pt | null, items: T[]): { ordered: T[]; legs: (number | null)[] } {
  const located = items.filter(hasPt)
  const rest = items.filter((x) => !hasPt(x))

  // 1. Tetangga terdekat.
  const left = [...located]
  const path: (T & Pt)[] = []
  let cur: Pt | null = start
  while (left.length) {
    let best = 0
    if (cur) {
      let bd = Infinity
      left.forEach((x, i) => {
        const d = meters(cur!, x)
        if (d < bd) [bd, best] = [d, i]
      })
    }
    cur = left[best]
    path.push(...left.splice(best, 1))
  }

  // 2. 2-opt: balik segmen selama lintasan jadi lebih pendek (titik awal tetap).
  for (let improved = true; improved; ) {
    improved = false
    for (let i = 0; i < path.length - 1; i++) {
      for (let k = i + 1; k < path.length; k++) {
        const next = [...path.slice(0, i), ...path.slice(i, k + 1).reverse(), ...path.slice(k + 1)]
        if (pathLength(start, next) + 1e-6 < pathLength(start, path)) {
          path.splice(0, path.length, ...next)
          improved = true
        }
      }
    }
  }

  const legs: (number | null)[] = path.map((p, i) => (i === 0 ? (start ? meters(start, p) : null) : meters(path[i - 1], p)))
  return { ordered: [...path, ...rest], legs: [...legs, ...rest.map(() => null)] }
}

/** "850 m" / "1,2 km" */
export const jarakText = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} km`)

/** Link petunjuk arah Google Maps (aplikasi di HP, browser di desktop). Tanpa API key. */
export const directionsUrl = (p: Pt) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}&travelmode=driving`

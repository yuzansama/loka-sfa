// Urutan kunjungan yang disarankan: tetangga terdekat dari titik awal, lalu diperbaiki 2-opt.
// Jarak: matriks jarak jalan dari OSRM (OpenStreetMap) kalau tersedia, selain itu garis lurus (haversine).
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

export type Dist = (a: Pt, b: Pt) => number

/** Panjang lintasan terbuka start → p[0] → … → p[n-1] (start opsional). */
function pathLength(start: Pt | null, p: Pt[], dist: Dist) {
  let d = start && p.length ? dist(start, p[0]) : 0
  for (let i = 1; i < p.length; i++) d += dist(p[i - 1], p[i])
  return d
}

// ponytail: server demo publik (tanpa SLA); kalau dipakai banyak sales, self-host OSRM dan isi NEXT_PUBLIC_OSRM_URL.
const OSRM = process.env.NEXT_PUBLIC_OSRM_URL ?? 'https://router.project-osrm.org'

const key = (p: Pt) => `${p.lng},${p.lat}`

/**
 * Jarak lewat jalan (meter) antar semua titik, satu request ke server demo OSRM (gratis, tanpa SLA).
 * Gagal / lambat / >100 titik → null, pemanggil pakai garis lurus.
 */
export async function roadDistance(points: Pt[]): Promise<Dist | null> {
  const keys = [...new Set(points.map(key))]
  if (keys.length < 2 || keys.length > 100) return null
  try {
    const res = await fetch(`${OSRM}/table/v1/driving/${keys.join(';')}?annotations=distance`, {
      headers: { 'User-Agent': 'RuteSales/1.0' },
      signal: AbortSignal.timeout(4000),
      next: { revalidate: 86400 },
    })
    const body = (await res.json()) as { code?: string; distances?: (number | null)[][] }
    if (!res.ok || body.code !== 'Ok' || !body.distances) return null
    const idx = new Map(keys.map((k, i) => [k, i]))
    const m = body.distances
    return (a, b) => m[idx.get(key(a))!]?.[idx.get(key(b))!] ?? meters(a, b)
  } catch {
    return null
  }
}

/**
 * Urutkan item yang punya koordinat menjadi lintasan pendek mulai dari `start`
 * (atau dari item pertama kalau `start` kosong). Item tanpa koordinat ditaruh di akhir, urutan aslinya.
 * `legs[i]` = jarak (m) dari titik sebelumnya ke item i; null kalau tidak bisa dihitung.
 */
export function planRoute<T extends Located>(
  start: Pt | null,
  items: T[],
  dist: Dist = meters,
): { ordered: T[]; legs: (number | null)[] } {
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
        const d = dist(cur!, x)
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
        if (pathLength(start, next, dist) + 1e-6 < pathLength(start, path, dist)) {
          path.splice(0, path.length, ...next)
          improved = true
        }
      }
    }
  }

  const legs: (number | null)[] = path.map((p, i) => (i === 0 ? (start ? dist(start, p) : null) : dist(path[i - 1], p)))
  return { ordered: [...path, ...rest], legs: [...legs, ...rest.map(() => null)] }
}

/** Panjang rute lewat jalan (m) melewati semua titik berurutan; gagal → null. Titik lama tidak berubah, jadi di-cache 30 hari. */
async function roadLength(points: Pt[]): Promise<number | null> {
  try {
    const res = await fetch(`${OSRM}/route/v1/driving/${points.map(key).join(';')}?overview=false`, {
      headers: { 'User-Agent': 'RuteSales/1.0' },
      signal: AbortSignal.timeout(4000),
      next: { revalidate: 30 * 86400 },
    })
    const body = (await res.json()) as { code?: string; routes?: { distance: number }[] }
    return body.code === 'Ok' ? (body.routes?.[0]?.distance ?? null) : null
  } catch {
    return null
  }
}

/**
 * Jarak tempuh tiap kelompok titik (mis. check-in satu sales dalam satu hari, urut jam):
 * lewat jalan kalau OSRM bisa, selain itu garis lurus (`road: false`).
 * ponytail: 4 request paralel ke OSRM; ratusan sales-hari yang belum ter-cache bisa lambat sekali di awal.
 */
export async function travelled(groups: Pt[][]): Promise<{ m: number; road: boolean }[]> {
  const out: { m: number; road: boolean }[] = []
  for (let i = 0; i < groups.length; i += 4) {
    const batch = groups.slice(i, i + 4).map(async (g) => {
      if (g.length < 2) return { m: 0, road: true }
      const r = g.length <= 100 ? await roadLength(g) : null
      return r !== null ? { m: r, road: true } : { m: g.slice(1).reduce((s, p, j) => s + meters(g[j], p), 0), road: false }
    })
    out.push(...(await Promise.all(batch)))
  }
  return out
}

/** Garis rute lewat jalan untuk peta: [lat, lng][] mengikuti urutan titik; gagal → null. */
export async function roadPath(points: Pt[]): Promise<[number, number][] | null> {
  if (points.length < 2 || points.length > 100) return null
  try {
    const res = await fetch(`${OSRM}/route/v1/driving/${points.map(key).join(';')}?overview=full&geometries=geojson`, {
      signal: AbortSignal.timeout(8000),
    })
    const body = (await res.json()) as { code?: string; routes?: { geometry: { coordinates: [number, number][] } }[] }
    const coords = body.code === 'Ok' ? body.routes?.[0]?.geometry.coordinates : undefined
    return coords ? coords.map(([lng, lat]) => [lat, lng]) : null
  } catch {
    return null
  }
}

/** "850 m" / "1,2 km" */
export const jarakText = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toLocaleString('id-ID', { maximumFractionDigits: m < 100000 ? 1 : 0 })} km`)

/** Link petunjuk arah Google Maps (aplikasi di HP, browser di desktop). Tanpa API key. */
export const directionsUrl = (p: Pt) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}&travelmode=driving`

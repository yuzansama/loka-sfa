'use client'

import 'leaflet/dist/leaflet.css'
import type { Map as LMap } from 'leaflet'
import { useEffect, useRef, useState } from 'react'
import type { VisitState } from '@/components/ui'
import { directionsUrl, meters, roadPath, type Pt } from '@/lib/route'

export type MapStop = Pt & { id: string; nama: string; n: number; state: VisitState; jarak: string | null }

const ll = (p: Pt): [number, number] => [p.lat, p.lng]

/**
 * Peta rute (OpenStreetMap + Leaflet), dimuat hanya saat dibuka supaya halaman tetap ringan.
 * `path` = titik awal + outlet belum dikunjungi sesuai urutan; garisnya mengikuti jalan (OSRM),
 * kalau gagal jadi garis putus-putus lurus.
 */
export function RouteMap({ start, stops, path }: { start: Pt | null; stops: MapStop[]; path: Pt[] }) {
  const box = useRef<HTMLDivElement>(null)
  const [open, setOpen] = useState(false)

  useEffect(() => {
    if (!open || !box.current) return
    let map: LMap | undefined
    let dead = false
    ;(async () => {
      const L = (await import('leaflet')).default
      if (dead || !box.current) return
      map = L.map(box.current, { scrollWheelZoom: false })
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(map)

      for (const s of stops) {
        const label = s.state === 'order' ? '✓' : s.state === 'tidak' ? '✕' : String(s.n)
        const icon = L.divIcon({ className: '', html: `<span class="map-pin" data-state="${s.state}">${label}</span>`, iconSize: [30, 30], iconAnchor: [15, 15] })
        // Popup dibangun dengan DOM + textContent: nama outlet berasal dari input pengguna.
        const pop = document.createElement('div')
        pop.className = 'map-pop'
        const title = pop.appendChild(document.createElement('strong'))
        title.textContent = `${s.n}. ${s.nama}`
        if (s.jarak) pop.appendChild(document.createElement('span')).textContent = s.jarak
        const links = pop.appendChild(document.createElement('span'))
        const card = links.appendChild(document.createElement('a'))
        card.href = `#o-${s.id}`
        card.textContent = s.state === 'belum' ? 'Check-in' : 'Lihat'
        if (s.state === 'belum') {
          const go = links.appendChild(document.createElement('a'))
          go.href = directionsUrl(s)
          go.target = '_blank'
          go.rel = 'noopener noreferrer'
          go.textContent = 'Arahkan'
        }
        L.marker(ll(s), { icon, title: s.nama }).bindPopup(pop).addTo(map)
      }

      const bounds = L.latLngBounds(stops.map(ll))
      if (start) {
        L.circleMarker(ll(start), { radius: 7, color: '#ffffff', weight: 2, fillColor: '#2b50d8', fillOpacity: 1 }).bindTooltip('Titik awal').addTo(map)
        // Titik awal jauh (mis. sales masih di kota lain) tidak ikut di-zoom, supaya outlet tetap terbaca.
        if (stops.some((s) => meters(start, s) < 30000)) bounds.extend(ll(start))
      }
      map.fitBounds(bounds, { padding: [28, 28], maxZoom: 16 })

      if (path.length >= 2) {
        const line = await roadPath(path)
        if (dead) return
        L.polyline(line ?? path.map(ll), { color: '#2b50d8', weight: 4, opacity: 0.7, dashArray: line ? undefined : '6 8' }).addTo(map)
      }
    })()
    return () => {
      dead = true
      map?.remove()
    }
  }, [open, start, stops, path])

  return (
    <details className="panel mb-3 overflow-hidden" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="cursor-pointer px-4 py-3 text-[14px] font-bold text-blue">{open ? 'Tutup peta' : 'Lihat peta rute'}</summary>
      {/* isolate: z-index Leaflet (400+) tidak menimpa navigasi bawah */}
      <div ref={box} className="isolate h-[280px] w-full border-t border-line" />
    </details>
  )
}

'use client'

import { useState, useTransition, type ReactNode } from 'react'

type Pos = { lat: number; lng: number } | null

/** Batas waktu total mencari lokasi; lewat dari ini check-in jalan tanpa GPS. */
export const LOCATE_TIMEOUT_MS = 12_000

/** Lokasi HP sekarang, atau null kalau ditolak / tidak didukung / timeout. */
export function locate(timeoutMs = LOCATE_TIMEOUT_MS): Promise<Pos> {
  return new Promise((resolve) => {
    if (!('geolocation' in navigator)) return resolve(null)
    // Batas waktu sendiri: opsi `timeout` browser baru berjalan setelah izin diputuskan. Di aplikasi Android
    // (TWA) izin yang ditolak bisa membuat callback tidak pernah dipanggil, dan check-in macet (ACK D-05).
    const timer = setTimeout(() => resolve(null), timeoutMs)
    navigator.geolocation.getCurrentPosition(
      (p) => {
        clearTimeout(timer)
        resolve({ lat: p.coords.latitude, lng: p.coords.longitude })
      },
      () => {
        clearTimeout(timer)
        resolve(null)
      },
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 60_000 },
    )
  })
}

/**
 * Form check-in yang menyertakan koordinat GPS. GPS gagal → tetap check-in tanpa lokasi
 * (ditandai di app). Jarak ke outlet dihitung database, bukan di sini.
 * `action` tetap di <form>: sebelum JS termuat (sinyal lambat) submit tetap check-in, tanpa koordinat.
 * Setelah hydrate, onSubmit memanggil preventDefault sehingga React tidak menjalankan action dua kali.
 */
export function GeoCheckInForm({
  action,
  id,
  className,
  children,
}: {
  action: (fd: FormData) => Promise<void>
  id?: string
  className?: string
  children: ReactNode
}) {
  const [locating, setLocating] = useState(false)
  const [pending, start] = useTransition()
  const busy = locating || pending

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (busy) return
    const fd = new FormData(e.currentTarget)
    setLocating(true)
    const pos = await locate()
    setLocating(false)
    if (pos) {
      fd.set('lat', String(pos.lat))
      fd.set('lng', String(pos.lng))
    }
    start(() => action(fd))
  }

  return (
    <form id={id} action={action} onSubmit={onSubmit} className={`needs-sync-free ${className ?? ''}`} aria-busy={busy}>
      <fieldset disabled={busy} className="contents">
        {children}
      </fieldset>
      {locating && (
        <span role="status" className="text-[12px] text-mute">
          Mengambil lokasi…
        </span>
      )}
    </form>
  )
}

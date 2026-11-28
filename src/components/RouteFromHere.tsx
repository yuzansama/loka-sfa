'use client'

import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { locate } from './GeoCheckInForm'

/** Ambil lokasi HP sekarang lalu muat ulang rute dengan urutan mulai dari titik ini. */
export function RouteFromHere() {
  const router = useRouter()
  const [state, setState] = useState<'idle' | 'busy' | 'fail'>('idle')
  return (
    <button
      type="button"
      className="text-[13px] font-semibold text-blue underline disabled:opacity-60"
      disabled={state === 'busy'}
      onClick={async () => {
        setState('busy')
        const pos = await locate()
        if (!pos) return setState('fail')
        setState('idle')
        router.replace(`/rute?dari=${pos.lat.toFixed(5)},${pos.lng.toFixed(5)}`)
      }}
    >
      {state === 'busy' ? 'Mengambil lokasi…' : state === 'fail' ? 'Lokasi tidak didapat, coba lagi' : 'Urutkan dari lokasi saya'}
    </button>
  )
}

'use client'

import { useEffect } from 'react'

/** Daftarkan service worker (hanya production, supaya dev server tidak ikut di-cache). */
export function RegisterSW() {
  useEffect(() => {
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {})
    }
  }, [])
  return null
}

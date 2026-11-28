'use client'

import { useEffect } from 'react'
import { getSnapshot, kvSet, notifyChanged, queueAll, type Snapshot } from '@/lib/offline/store'

/**
 * Simpan data rute terbaru ke HP setiap halaman rute dibuka online, supaya bisa dipakai offline.
 * Kunjungan lokal dibuang kalau antrian sudah kosong (server sudah jadi sumber kebenaran),
 * atau kalau HP sekarang dipakai akun lain.
 */
export function OfflineSnapshot({ snapshot }: { snapshot: Omit<Snapshot, 'saved_at'> }) {
  useEffect(() => {
    ;(async () => {
      try {
        const prev = await getSnapshot()
        const queue = await queueAll()
        const otherUser = prev && (prev.user_id !== snapshot.user_id || prev.company !== snapshot.company)
        await kvSet('snapshot', { ...snapshot, saved_at: new Date().toISOString() })
        if (!queue.length || otherUser) await kvSet('visits', [])
        notifyChanged()
      } catch {
        // IndexedDB tidak tersedia (mis. mode privat): app tetap jalan online.
      }
    })()
  }, [snapshot])
  return null
}

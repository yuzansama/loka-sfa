'use client'

import { useRouter } from 'next/navigation'
import { useEffect } from 'react'

// ponytail: refresh tiap 30 detik (HANDOVER §4 minimum); ganti ke Supabase Realtime kalau perlu instan.
export function AutoRefresh() {
  const router = useRouter()
  useEffect(() => {
    const t = setInterval(() => router.refresh(), 30000)
    return () => clearInterval(t)
  }, [router])
  return null
}

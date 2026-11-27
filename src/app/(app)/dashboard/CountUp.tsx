'use client'

import { useEffect, useState } from 'react'
import { rupiah } from '@/lib/format'

type Kind = 'pct' | 'rupiah' | 'menit' | 'int'

const fmt = (kind: Kind, n: number) =>
  kind === 'pct' ? `${Math.round(n)}%` : kind === 'rupiah' ? rupiah(n) : kind === 'menit' ? `${Math.round(n)} mnt` : String(Math.round(n))

/** Angka KPI yang menghitung naik saat muncul (dilewati kalau prefers-reduced-motion). */
export function CountUp({ value, kind }: { value: number | null; kind: Kind }) {
  const [shown, setShown] = useState(value ?? 0)

  useEffect(() => {
    if (value === null || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const start = performance.now()
    const dur = 900
    let raf = requestAnimationFrame(function step(t) {
      const p = Math.min(1, (t - start) / dur)
      setShown(value * (1 - Math.pow(1 - p, 3))) // ease-out cubic
      if (p < 1) raf = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(raf)
  }, [value])

  if (value === null) return <>–</>
  return <>{fmt(kind, shown)}</>
}

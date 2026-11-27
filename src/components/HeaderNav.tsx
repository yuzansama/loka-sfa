'use client'

import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'

type Item = { href: string; label: string }

export function HeaderNav({ items, today, bottomNav }: { items: Item[]; today: string; bottomNav: boolean }) {
  const pathname = usePathname()
  const params = useSearchParams()
  const router = useRouter()
  const tanggal = params.get('tanggal') ?? today
  const q = tanggal === today ? '' : `?tanggal=${tanggal}`
  const showDate = pathname === '/rute' || pathname === '/dashboard'

  function changeDate(v: string) {
    const next = new URLSearchParams(params)
    if (v) next.set('tanggal', v)
    else next.delete('tanggal')
    next.delete('pesan')
    next.delete('ok')
    router.push(`${pathname}?${next}`)
  }

  return (
    <>
      <nav aria-label="Menu utama" className={`flex gap-1 ${bottomNav ? 'max-sm:hidden' : ''}`}>
        {items.map((it) => {
          const base = it.href.split('/').slice(0, 2).join('/')
          const active = pathname.startsWith(base) || (base === '/rute' && pathname.startsWith('/kunjungan'))
          return (
            <Link
              key={it.href}
              href={it.href.startsWith('/master') ? it.href : `${it.href}${q}`}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-11 items-center rounded-lg border px-[14px] text-[15px] ${
                active
                  ? 'border-sun bg-sun font-bold text-[#0d1a3a]!'
                  : 'border-transparent font-semibold text-(--bar-mute) hover:bg-(--bar-hover) hover:text-(--bar-fg)'
              }`}
            >
              {it.label}
            </Link>
          )
        })}
      </nav>
      {showDate && (
        <label className="flex items-center gap-2 text-[13px] text-mute">
          <span className="max-sm:sr-only">Tanggal</span>
          <input
            id="date"
            type="date"
            className="input h-11 w-[156px] px-3 sm:w-[169px]"
            value={tanggal}
            onChange={(e) => changeDate(e.target.value)}
          />
        </label>
      )}
    </>
  )
}

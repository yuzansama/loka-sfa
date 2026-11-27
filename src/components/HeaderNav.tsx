'use client'

import Link from 'next/link'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'

type Item = { href: string; label: string }

export function HeaderNav({ items, today }: { items: Item[]; today: string }) {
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
      <nav aria-label="Menu utama" className="flex gap-1">
        {items.map((it) => {
          const base = it.href.split('/').slice(0, 2).join('/')
          const active = pathname.startsWith(base) || (base === '/rute' && pathname.startsWith('/kunjungan'))
          return (
            <Link
              key={it.href}
              href={it.href.startsWith('/master') ? it.href : `${it.href}${q}`}
              aria-current={active ? 'page' : undefined}
              className={`flex min-h-11 items-center rounded-lg border px-[14px] text-[15px] font-medium ${
                active ? 'border-line bg-panel2 text-ink' : 'border-transparent text-mute hover:text-ink'
              }`}
            >
              {it.label}
            </Link>
          )
        })}
      </nav>
      {showDate && (
        <label className="flex items-center gap-2 text-[13px] text-mute">
          Tanggal
          <input
            id="date"
            type="date"
            className="input h-[49px] w-[169px] px-[13px]"
            value={tanggal}
            onChange={(e) => changeDate(e.target.value)}
          />
        </label>
      )}
    </>
  )
}

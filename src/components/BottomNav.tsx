'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Icon } from './ui'

/** Navigasi bawah mengambang untuk sales di HP (< 600px). */
export function BottomNav({
  activeVisitId,
  nama,
  logout,
}: {
  activeVisitId: string | null
  nama: string
  logout: () => Promise<void>
}) {
  const pathname = usePathname()
  return (
    <nav className="bottom-nav" aria-label="Navigasi bawah">
      <Link href="/rute" aria-current={pathname === '/rute' ? 'page' : undefined}>
        <Icon name="route" size={22} />
        Rute
      </Link>
      {activeVisitId ? (
        <Link href={`/kunjungan/${activeVisitId}`} aria-current={pathname.startsWith('/kunjungan') ? 'page' : undefined}>
          <span className="relative">
            <Icon name="store" size={22} />
            <span className="absolute -right-1 -top-1 size-2.5 rounded-pill border-2 border-white bg-blue" aria-hidden="true" />
          </span>
          Kunjungan
          <span className="sr-only"> (ada kunjungan aktif)</span>
        </Link>
      ) : (
        <span aria-disabled="true" title="Belum ada kunjungan aktif">
          <Icon name="store" size={22} />
          Kunjungan
        </span>
      )}
      <form action={logout} data-logout className="grid">
        <button aria-label={`Keluar (${nama})`}>
          <Icon name="logout" size={22} />
          Keluar
        </button>
      </form>
    </nav>
  )
}

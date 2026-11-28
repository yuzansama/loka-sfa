import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { HeaderNav } from '@/components/HeaderNav'
import { Logo } from '@/components/ui'
import { getProfile, type Role } from '@/lib/auth'
import { todayWIB } from '@/lib/format'
import { SyncStatus } from '@/components/SyncStatus'
import { logout } from '../login/actions'

const NAV: Record<Role, { href: string; label: string }[]> = {
  sales: [
    { href: '/rute', label: 'Rute saya' },
    { href: '/outlet/baru', label: 'Toko baru' },
  ],
  supervisor: [
    { href: '/dashboard', label: 'Dashboard' },
    { href: '/tinjauan', label: 'Tinjauan' },
  ],
  admin: [
    { href: '/dashboard', label: 'Dashboard' },
    { href: '/tinjauan', label: 'Tinjauan' },
    { href: '/master/outlet', label: 'Master data' },
  ],
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const profile = await getProfile()
  if (!profile) redirect('/login')
  const sales = profile.role === 'sales'

  return (
    <div className={sales ? 'has-bottom-nav' : undefined}>
      <header className="app-bar sticky top-0 z-10">
        <div className="page-x flex flex-wrap items-center gap-[10px] py-2 sm:py-[10px]">
          <div className="flex-1">
            <Logo />
          </div>
          <Suspense>
            <HeaderNav items={NAV[profile.role]} today={todayWIB()} bottomNav={sales} />
          </Suspense>
          <form action={logout} data-logout className={`flex items-center gap-2 ${sales ? 'max-sm:hidden' : ''}`}>
            <span className="grid text-right text-[13px] leading-tight text-mute">
              <span>{profile.nama}</span>
              <span className="font-semibold">{profile.company}</span>
            </span>
            <button className="btn btn-on-deep text-[15px]">Keluar</button>
          </form>
        </div>
      </header>
      {/* Bottom nav dirender oleh halaman sales (bukan layout) supaya status kunjungan aktif selalu segar. */}
      <main className={sales ? 'max-sm:pb-[calc(96px+env(safe-area-inset-bottom))]' : undefined}>
        {sales && (
          <div className="page-x pt-4 empty:hidden">
            <SyncStatus />
          </div>
        )}
        {children}
      </main>
    </div>
  )
}

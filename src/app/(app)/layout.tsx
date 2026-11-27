import { Suspense } from 'react'
import { redirect } from 'next/navigation'
import { HeaderNav } from '@/components/HeaderNav'
import { Logo } from '@/components/ui'
import { getProfile, type Role } from '@/lib/auth'
import { todayWIB } from '@/lib/format'
import { logout } from '../login/actions'

const NAV: Record<Role, { href: string; label: string }[]> = {
  sales: [{ href: '/rute', label: 'Rute saya' }],
  supervisor: [{ href: '/dashboard', label: 'Dashboard' }],
  admin: [
    { href: '/dashboard', label: 'Dashboard' },
    { href: '/master/outlet', label: 'Master data' },
  ],
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const profile = await getProfile()
  if (!profile) redirect('/login')
  const sales = profile.role === 'sales'

  return (
    <div className={sales ? 'has-bottom-nav' : undefined}>
      <header className="sticky top-0 z-10 border-b border-line bg-[#0e1320e0] backdrop-blur-md">
        <div className="page-x flex flex-wrap items-center gap-[10px] py-2 sm:py-[10px]">
          <div className="flex-1">
            <Logo />
          </div>
          <Suspense>
            <HeaderNav items={NAV[profile.role]} today={todayWIB()} bottomNav={sales} />
          </Suspense>
          <form action={logout} className={`flex items-center gap-2 ${sales ? 'max-sm:hidden' : ''}`}>
            <span className="text-[13px] text-mute">{profile.nama}</span>
            <button className="btn btn-soft text-[15px]">Keluar</button>
          </form>
        </div>
      </header>
      {/* Bottom nav dirender oleh halaman sales (bukan layout) supaya status kunjungan aktif selalu segar. */}
      <main className={sales ? 'max-sm:pb-[calc(72px+env(safe-area-inset-bottom))]' : undefined}>{children}</main>
    </div>
  )
}

import { redirect } from 'next/navigation'
import { Logo, Notice } from '@/components/ui'
import { getProfile, homeFor } from '@/lib/auth'
import { login } from './actions'

export const metadata = { title: 'Masuk · RuteSales SFA' }

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const profile = await getProfile()
  if (profile) redirect(homeFor(profile.role))
  const { pesan } = await searchParams

  return (
    <>
      <header className="border-b border-line bg-[#0e1320e0]">
        <div className="page-x flex min-h-[70px] items-center py-[10px]">
          <Logo />
        </div>
      </header>
      <main>
        <section className="page">
          <p className="mb-1 text-[13px] text-mute">Sales force automation</p>
          <h1 className="h1">Masuk</h1>
          <div className="mt-[22px] max-w-narrow">
            <Notice pesan={pesan} />
            <form action={login} className="panel grid gap-3 p-4">
              <label className="label">
                Email
                <input className="input" name="email" type="email" autoComplete="email" required placeholder="nama@perusahaan.co.id" />
              </label>
              <label className="label">
                Password
                <input className="input" name="password" type="password" autoComplete="current-password" required />
              </label>
              <button className="btn btn-primary mt-1 w-full">Masuk</button>
            </form>
            <p className="mt-2 text-[13px] text-mute">Sales diarahkan ke rute hari ini, supervisor &amp; admin ke dashboard.</p>
          </div>
        </section>
      </main>
    </>
  )
}

import Link from 'next/link'
import { BottomNav } from '@/components/BottomNav'
import { Notice } from '@/components/ui'
import { requireRole } from '@/lib/auth'
import { longDate, timeWIB } from '@/lib/format'
import { createClient } from '@/lib/supabase/server'
import { logout } from '../../../login/actions'
import { ajukanOutlet } from './actions'
import { NewOutletForm } from './NewOutletForm'

export const metadata = { title: 'Daftarkan toko baru · RuteSales SFA' }

type Req = { id: string; nama: string; area: string; status: 'diajukan' | 'aktif' | 'ditolak'; diajukan_at: string; catatan_review: string | null }
const STATUS = {
  diajukan: { text: 'Menunggu persetujuan', cls: 'bg-pale text-deep' },
  aktif: { text: 'Disetujui, masuk rute', cls: 'bg-[#e3f6ee] text-green' },
  ditolak: { text: 'Ditolak', cls: 'bg-[#fcede3] text-verm' },
} as const
const dateWIB = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date(iso))

export default async function OutletBaruPage({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const profile = await requireRole('sales')
  const sp = await searchParams
  const supabase = await createClient()
  const [{ data: reqs }, { data: active }, { data: mine }] = await Promise.all([
    supabase
      .from('outlets')
      .select('id, nama, area, status, diajukan_at, catatan_review')
      .eq('diajukan_oleh', profile.id)
      .order('diajukan_at', { ascending: false })
      .limit(20),
    supabase.from('visits').select('id').eq('sales_id', profile.id).is('check_out', null).maybeSingle(),
    // Area default: area outlet sales ini yang paling sering (biasanya wilayah yang sama).
    supabase.from('outlets').select('area').eq('sales_id', profile.id).eq('aktif', true),
  ])
  const counts = new Map<string, number>()
  for (const o of mine ?? []) counts.set(o.area, (counts.get(o.area) ?? 0) + 1)
  const area = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''

  return (
    <>
      <section className="page max-w-xl">
        <Notice pesan={sp.pesan} ok={sp.ok} />
        <Link href="/rute" className="text-[14px] font-bold text-blue">
          ← Rute
        </Link>
        <h1 className="h1 mt-2">Daftarkan toko baru</h1>
        <p className="mb-4 mt-2 text-[14px] leading-6 text-mute">
          Isi di depan toko. Lokasi GPS dan foto terekam otomatis, lalu supervisor/admin menyetujui sebelum toko masuk rute.
        </p>
        <NewOutletForm action={ajukanOutlet} area={area} />

        {(reqs ?? []).length > 0 && (
          <>
            <h2 className="h2 mb-2 mt-8">Pengajuan saya</h2>
            <ul className="grid gap-2">
              {(reqs as Req[]).map((r) => (
                <li key={r.id} className="panel px-4 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-bold">{r.nama}</p>
                    <span className={`rounded-pill px-[10px] py-[2px] text-[12px] font-bold ${STATUS[r.status].cls}`}>{STATUS[r.status].text}</span>
                  </div>
                  <p className="text-[13px] text-mute">
                    {r.area} · {longDate(dateWIB(r.diajukan_at))} {timeWIB(r.diajukan_at)}
                  </p>
                  {r.catatan_review && <p className="mt-1 text-[13px]">Catatan: {r.catatan_review}</p>}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      {/* Di luar section: animasi .page memakai transform, yang membuat position:fixed ikut section. */}
      <BottomNav activeVisitId={active?.id ?? null} nama={profile.nama} logout={logout} />
    </>
  )
}

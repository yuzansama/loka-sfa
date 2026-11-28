import Link from 'next/link'
import { Notice } from '@/components/ui'
import { setAktif } from './actions'

const TABS = [
  { key: 'outlet', href: '/master/outlet', label: 'Outlet' },
  { key: 'produk', href: '/master/produk', label: 'Produk & harga' },
  { key: 'user', href: '/master/user', label: 'User' },
] as const

export function MasterHeader({ active, sp }: { active: (typeof TABS)[number]['key']; sp: Record<string, string | string[]> }) {
  return (
    <>
      <Notice pesan={sp.pesan} ok={sp.ok} />
      <h1 className="h1">Master data</h1>
      <p className="mt-2 text-[13px] leading-5 text-mute">
        Data yang dinonaktifkan tidak muncul di rute & order, tapi riwayat kunjungannya tetap tersimpan.
      </p>
      <nav aria-label="Master data" className="mt-5 flex flex-wrap gap-1">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={t.href}
            aria-current={t.key === active ? 'page' : undefined}
            className={`flex min-h-11 items-center rounded-lg border px-[14px] text-[15px] font-medium ${
              t.key === active ? 'border-line bg-panel2 text-ink' : 'border-transparent text-mute hover:text-ink'
            }`}
          >
            {t.label}
          </Link>
        ))}
      </nav>
    </>
  )
}

export function ItemRow({
  table,
  id,
  aktif,
  title,
  meta,
  editHref,
}: {
  table: 'outlets' | 'products'
  id: string
  aktif: boolean
  title: string
  meta: string
  editHref: string
}) {
  return (
    <li className="flex items-center justify-between gap-3 border-b border-line py-[12px]">
      <div className="min-w-0">
        <p className={`text-[16px] font-bold ${aktif ? '' : 'text-mute'}`}>{title}</p>
        <p className="text-[13px] text-mute">{meta}</p>
        {!aktif && (
          <span className="chip mt-1 text-mute">
            <span aria-hidden="true">✕</span>Nonaktif
          </span>
        )}
      </div>
      <div className="flex shrink-0 gap-2">
        <Link className="btn btn-soft" href={editHref}>
          Ubah
        </Link>
        <form action={setAktif}>
          <input type="hidden" name="table" value={table} />
          <input type="hidden" name="id" value={id} />
          <input type="hidden" name="aktif" value={String(!aktif)} />
          <button className="btn btn-soft">{aktif ? 'Nonaktifkan' : 'Aktifkan'}</button>
        </form>
      </div>
    </li>
  )
}

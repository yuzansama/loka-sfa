import Link from 'next/link'
import { requireRole, type Role } from '@/lib/auth'
import { authAdminFor } from '@/lib/supabase/admin'
import { createClient, currentTenant } from '@/lib/supabase/server'
import { MasterHeader } from '../MasterHeader'
import { saveUser } from './actions'

export const metadata = { title: 'Master user · RuteSales SFA' }

type User = { id: string; nama: string; role: Role; aktif: boolean }

const ROLE_LABEL: Record<Role, string> = { sales: 'Sales', supervisor: 'Supervisor', admin: 'Admin' }

export default async function UserPage({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  const me = await requireRole('admin')
  const sp = await searchParams
  const supabase = await createClient()
  const tenant = await currentTenant()
  const authAdmin = tenant ? authAdminFor(tenant) : null

  const [{ data: profiles }, emails] = await Promise.all([
    supabase.from('profiles').select('id, nama, role, aktif').order('aktif', { ascending: false }).order('nama'),
    // ponytail: satu halaman 1000 user; cukup untuk satu company, paginasi kalau lebih
    authAdmin
      ? authAdmin.listUsers({ perPage: 1000 }).then(({ data }) => new Map(data.users.map((u) => [u.id, u.email ?? ''])))
      : Promise.resolve(new Map<string, string>()),
  ])
  const list = (profiles ?? []) as User[]
  const edit = list.find((u) => u.id === sp.edit)
  const isMe = edit?.id === me.id

  return (
    <section className="page">
      <MasterHeader active="user" sp={sp} />
      {!authAdmin && (
        <p className="panel mt-5 p-4 text-[14px] text-mute">
          Membuat user dan mengganti password belum aktif untuk company ini: secret key Supabase belum dipasang
          di konfigurasi server (<code>TENANTS</code>). Nama, role, dan status aktif tetap bisa diubah.
        </p>
      )}
      <div className="mt-6 grid items-start gap-7 min-[900px]:grid-cols-2">
        <div>
          <h2 className="h2 mb-3">{edit ? `Ubah ${edit.nama}` : 'User baru'}</h2>
          {edit || authAdmin ? (
            <form key={edit?.id ?? 'baru'} action={saveUser} className="panel grid grid-cols-2 gap-3 p-4">
              {edit && <input type="hidden" name="id" value={edit.id} />}
              <label className="label col-span-2">
                Nama
                <input className="input" name="nama" required maxLength={80} placeholder="Budi Santoso" defaultValue={edit?.nama} />
              </label>
              {!edit && (
                <label className="label col-span-2">
                  Email (dipakai untuk login)
                  <input className="input" name="email" type="email" required placeholder="budi@perusahaan.co.id" />
                </label>
              )}
              <label className="label">
                Role
                <select className="input" name="role" defaultValue={edit?.role ?? 'sales'} disabled={isMe}>
                  {(Object.keys(ROLE_LABEL) as Role[]).map((r) => (
                    <option key={r} value={r}>
                      {ROLE_LABEL[r]}
                    </option>
                  ))}
                </select>
              </label>
              {authAdmin && (
                <label className="label">
                  {edit ? 'Password baru (opsional)' : 'Password awal'}
                  <input
                    className="input"
                    name="password"
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    required={!edit}
                    placeholder="min. 8 karakter"
                  />
                </label>
              )}
              {edit && (
                <label className="col-span-2 flex min-h-11 items-center gap-2 text-[15px]">
                  <input type="checkbox" name="aktif" defaultChecked={edit.aktif} disabled={isMe} className="size-[18px] accent-blue" />
                  Aktif (bisa login)
                </label>
              )}
              {isMe && <p className="col-span-2 text-[13px] text-mute">Role dan status akun sendiri tidak bisa diubah di sini.</p>}
              <button className="btn btn-primary col-span-2">{edit ? 'Simpan' : 'Buat user'}</button>
              {edit && (
                <Link href="/master/user" className="btn btn-soft col-span-2">
                  Batal
                </Link>
              )}
            </form>
          ) : (
            <p className="text-[14px] text-mute">Pilih user di daftar untuk mengubah nama, role, atau status.</p>
          )}
          {!edit && authAdmin && (
            <p className="mt-2 text-[13px] leading-5 text-mute">
              Berikan email, password awal, dan kode perusahaan ke user. Password bisa diganti admin kapan saja.
            </p>
          )}
        </div>

        <div>
          <h2 className="h2 mb-1">Daftar user</h2>
          <ul>
            {list.map((u) => (
              <li key={u.id} className="flex items-center justify-between gap-3 border-b border-line py-[12px]">
                <div className="min-w-0">
                  <p className={`text-[16px] font-bold ${u.aktif ? '' : 'text-mute'}`}>
                    {u.nama}
                    {u.id === me.id && <span className="text-[13px] font-medium text-mute"> (Anda)</span>}
                  </p>
                  <p className="truncate text-[13px] text-mute">{[ROLE_LABEL[u.role], emails.get(u.id)].filter(Boolean).join(' · ')}</p>
                  {!u.aktif && (
                    <span className="chip mt-1 text-mute">
                      <span aria-hidden="true">✕</span>Nonaktif
                    </span>
                  )}
                </div>
                <Link className="btn btn-soft shrink-0" href={`/master/user?edit=${u.id}`}>
                  Ubah
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}

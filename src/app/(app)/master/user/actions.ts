'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { requireRole } from '@/lib/auth'
import { authAdminFor } from '@/lib/supabase/admin'
import { createClient, currentTenant } from '@/lib/supabase/server'

const PATH = '/master/user'
const go = (key: 'pesan' | 'ok', text: string): never => redirect(`${PATH}?${key}=${encodeURIComponent(text)}`)

const UserSchema = z.object({
  id: z.preprocess((v) => (v === '' ? undefined : v), z.uuid().optional()),
  nama: z.string().trim().min(1, { error: 'Nama wajib diisi' }).max(80),
  email: z.preprocess((v) => (v === '' ? undefined : v), z.email({ error: 'Email tidak valid' }).optional()),
  role: z.enum(['sales', 'supervisor', 'admin'], { error: 'Role tidak valid' }).optional(),
  password: z.preprocess(
    (v) => (v === '' ? undefined : v),
    z.string().min(8, { error: 'Password minimal 8 karakter' }).max(72).optional(),
  ),
  aktif: z.boolean(),
})

/** Buat user baru (email + password awal) atau ubah nama / role / aktif / password. */
export async function saveUser(formData: FormData) {
  const me = await requireRole('admin')
  const parsed = UserSchema.safeParse({ ...Object.fromEntries(formData), aktif: formData.get('aktif') !== null })
  if (!parsed.success) go('pesan', parsed.error.issues[0].message)
  const v = parsed.data!
  const tenant = await currentTenant()
  const authAdmin = tenant ? authAdminFor(tenant) : null
  const supabase = await createClient()

  if (!v.id) {
    if (!authAdmin) go('pesan', 'Membuat user belum aktif untuk company ini')
    if (!v.email || !v.password) go('pesan', 'Email dan password awal wajib diisi')
    const { data, error } = await authAdmin!.createUser({ email: v.email!, password: v.password!, email_confirm: true })
    if (error || !data.user) go('pesan', /already|registered|exists/i.test(error?.message ?? '') ? 'Email sudah terdaftar' : 'Gagal membuat user')
    // Profil dibuat trigger (role sales); nama & role diisi lewat sesi admin (RLS).
    const { data: prof } = await supabase
      .from('profiles')
      .update({ nama: v.nama, role: v.role ?? 'sales' })
      .eq('id', data.user!.id)
      .select('id')
      .maybeSingle()
    if (!prof) {
      await authAdmin!.deleteUser(data.user!.id)
      go('pesan', 'Gagal menyimpan profil user, user tidak jadi dibuat')
    }
    revalidatePath(PATH)
    go('ok', `User ${v.nama} dibuat`)
  }

  // Admin tidak bisa menurunkan role / menonaktifkan dirinya sendiri (supaya company tidak terkunci).
  const self = v.id === me.id
  const changes = self ? { nama: v.nama } : { nama: v.nama, role: v.role ?? 'sales', aktif: v.aktif }
  const { data: prof, error } = await supabase.from('profiles').update(changes).eq('id', v.id!).select('id').maybeSingle()
  if (error || !prof) go('pesan', 'Gagal menyimpan user')
  if (v.password) {
    if (!authAdmin) go('pesan', 'Mengganti password belum aktif untuk company ini')
    const { error: e2 } = await authAdmin!.updateUserById(v.id!, { password: v.password })
    if (e2) go('pesan', 'Data tersimpan, tapi password gagal diganti')
  }
  revalidatePath(PATH)
  go('ok', `User ${v.nama} diperbarui`)
}

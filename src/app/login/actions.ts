'use server'

import { cookies, headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { homeFor, type Role } from '@/lib/auth'
import { clearFailures, clientIp, loginBlocked, recordFailure, serverBusy } from '@/lib/login-limit'
import { serviceFor } from '@/lib/supabase/admin'
import { clientFor, currentTenant } from '@/lib/supabase/server'
import { CODE_PATTERN, findTenant, TENANT_COOKIE } from '@/lib/tenants'

// Satu pesan untuk kode perusahaan / email / password yang salah, supaya form login
// tidak bisa dipakai menebak company mana saja yang terdaftar.
const GAGAL = 'Kode perusahaan, email, atau password salah'
const TERLALU_SERING = 'Terlalu banyak percobaan login. Coba lagi dalam 15 menit.'
const SIBUK = 'Server sedang sibuk. Coba lagi dalam 1 menit.'

const LoginSchema = z.object({
  company: z.string().trim().toLowerCase().regex(CODE_PATTERN),
  email: z.email(),
  password: z.string().min(1),
})

const fail = (msg = GAGAL) => redirect(`/login?pesan=${encodeURIComponent(msg)}`)

export async function login(formData: FormData) {
  const parsed = LoginSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) fail()
  const { company, email, password } = parsed.data!
  const tenant = findTenant(company)
  if (!tenant) fail()

  // Batas percobaan per email+IP (pentest F-02). Juga menutup tebakan email lewat waktu respons (F-04).
  const service = serviceFor(tenant!)
  const ip = clientIp(await headers())
  if (await loginBlocked(service, email, ip)) fail(TERLALU_SERING)

  const cookieStore = await cookies()
  const supabase = clientFor(tenant!, cookieStore)
  const { data, error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) {
    // Server sibuk bukan password salah: jangan dihitung ke batas percobaan (SC-06), pesan jujur (SC-05).
    if (serverBusy(error)) {
      console.error('sign-in ditolak server', error.status, error.code)
      fail(SIBUK)
    }
    await recordFailure(service, email, ip)
    fail()
  }
  await clearFailures(service, email, ip)

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', data.user!.id)
    .eq('aktif', true)
    .maybeSingle()
  if (!profile) {
    await supabase.auth.signOut()
    fail('Akun tidak aktif. Hubungi admin perusahaan Anda.')
  }

  // Company yang dipakai request berikutnya. Juga dipakai mengisi ulang kode di form login.
  cookieStore.set(TENANT_COOKIE, tenant!.code, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 60 * 60 * 24 * 90,
  })
  redirect(homeFor(profile!.role as Role))
}

export async function logout() {
  const tenant = await currentTenant()
  if (tenant) await clientFor(tenant, await cookies()).auth.signOut()
  redirect('/login')
}

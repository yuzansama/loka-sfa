'use server'

import { redirect } from 'next/navigation'
import { z } from 'zod'
import { homeFor, type Role } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'

const LoginSchema = z.object({
  email: z.email({ error: 'Email tidak valid' }),
  password: z.string().min(1, { error: 'Password wajib diisi' }),
})

export async function login(formData: FormData) {
  const parsed = LoginSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) redirect(`/login?pesan=${encodeURIComponent(parsed.error.issues[0].message)}`)

  const supabase = await createClient()
  const { data, error } = await supabase.auth.signInWithPassword(parsed.data)
  if (error) redirect(`/login?pesan=${encodeURIComponent('Email atau password salah')}`)

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', data.user.id)
    .eq('aktif', true)
    .maybeSingle()
  if (!profile) {
    await supabase.auth.signOut()
    redirect(`/login?pesan=${encodeURIComponent('Akun tidak aktif. Hubungi admin.')}`)
  }
  redirect(homeFor(profile.role as Role))
}

export async function logout() {
  const supabase = await createClient()
  await supabase.auth.signOut()
  redirect('/login')
}

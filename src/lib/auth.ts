import { redirect } from 'next/navigation'
import { cache } from 'react'
import { cookies } from 'next/headers'
import { clientFor, currentTenant } from './supabase/server'

export type Role = 'sales' | 'supervisor' | 'admin'
export type Profile = { id: string; nama: string; role: Role; company: string }

export const getProfile = cache(async (): Promise<Profile | null> => {
  const tenant = await currentTenant()
  if (!tenant) return null
  const supabase = clientFor(tenant, await cookies())
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return null
  const { data } = await supabase
    .from('profiles')
    .select('id, nama, role')
    .eq('id', auth.user.id)
    .eq('aktif', true)
    .maybeSingle()
  return data ? { ...(data as Omit<Profile, 'company'>), company: tenant.nama } : null
})

export const homeFor = (role: Role) => (role === 'sales' ? '/rute' : '/dashboard')

/** Halaman hanya untuk role tertentu; selain itu dialihkan ke halaman utamanya. */
export async function requireRole(...roles: Role[]): Promise<Profile> {
  const profile = await getProfile()
  if (!profile) redirect('/login')
  if (!roles.includes(profile.role)) redirect(homeFor(profile.role))
  return profile
}

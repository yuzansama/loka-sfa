import { redirect } from 'next/navigation'
import { cache } from 'react'
import { cookies } from 'next/headers'
import { clientFor, currentTenant } from './supabase/server'
import { issuedBy } from './tenants'

export type Role = 'sales' | 'supervisor' | 'admin'
export type Profile = { id: string; nama: string; role: Role; company: string; companyCode: string }

export const getProfile = cache(async (): Promise<Profile | null> => {
  const tenant = await currentTenant()
  if (!tenant) return null
  const supabase = clientFor(tenant, await cookies())
  // Aturan "sudah login" yang sama dengan proxy.ts: token sah DAN diterbitkan Auth company ini.
  const { data: auth } = await supabase.auth.getClaims()
  if (!auth?.claims || !issuedBy(tenant, auth.claims.iss)) return null
  const { data } = await supabase
    .from('profiles')
    .select('id, nama, role')
    .eq('id', auth.claims.sub)
    .eq('aktif', true)
    .maybeSingle()
  return data ? { ...(data as Omit<Profile, 'company' | 'companyCode'>), company: tenant.nama, companyCode: tenant.code } : null
})

export const homeFor = (role: Role) => (role === 'sales' ? '/rute' : '/dashboard')

/** Halaman hanya untuk role tertentu; selain itu dialihkan ke halaman utamanya. */
export async function requireRole(...roles: Role[]): Promise<Profile> {
  const profile = await getProfile()
  if (!profile) redirect('/login')
  if (!roles.includes(profile.role)) redirect(homeFor(profile.role))
  return profile
}

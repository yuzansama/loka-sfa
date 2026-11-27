import { createServerClient } from '@supabase/ssr'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { authCookieName, findTenant, TENANT_COOKIE, type Tenant } from '../tenants'

type CookieStore = Awaited<ReturnType<typeof cookies>>

/** Company untuk request ini, dari cookie. Dihitung ulang tiap request: tidak ada state global. */
export async function currentTenant(): Promise<Tenant | null> {
  return findTenant((await cookies()).get(TENANT_COOKIE)?.value)
}

/** Client Supabase yang terhubung ke database milik company tertentu. */
export function clientFor(tenant: Tenant, cookieStore: CookieStore) {
  return createServerClient(tenant.url, tenant.key, {
    cookieOptions: { name: authCookieName(tenant) },
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options))
        } catch {
          // Dipanggil dari Server Component: sesi di-refresh oleh proxy.ts.
        }
      },
    },
  })
}

/** Client untuk company yang sedang login. Tanpa company yang valid → ke halaman login. */
export async function createClient() {
  const tenant = await currentTenant()
  if (!tenant) redirect('/login')
  return clientFor(tenant, await cookies())
}

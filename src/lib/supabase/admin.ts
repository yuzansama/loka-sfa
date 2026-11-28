import { createClient } from '@supabase/supabase-js'
import type { Tenant } from '../tenants'

/**
 * Client Auth admin (secret key) untuk SATU company. Hanya untuk membuat user, mengganti
 * password, dan membaca email user. Data lain tetap lewat sesi admin (RLS).
 * Jangan import dari Client Component: secret key tidak boleh sampai ke browser.
 * ponytail: tanpa paket `server-only`; file ini hanya dipakai server action & halaman server.
 */
export function authAdminFor(tenant: Tenant) {
  if (!tenant.secret) return null
  return createClient(tenant.url, tenant.secret, {
    auth: { persistSession: false, autoRefreshToken: false },
  }).auth.admin
}

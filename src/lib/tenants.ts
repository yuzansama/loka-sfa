import { z } from 'zod'

// Daftar company (tenant). Tiap company punya project Supabase SENDIRI, jadi datanya terpisah fisik.
// Hanya dibaca di server (tanpa prefix NEXT_PUBLIC_), tidak pernah masuk bundle browser.
// Isinya cuma kode, nama, URL dan publishable key. Service-role key TIDAK disimpan di sini:
// runtime app tidak memakainya, hanya script admin (lihat .env.scripts.local).
// ponytail: registry di env var cukup untuk puluhan company; kalau ratusan, pindah ke tabel di project
// Supabase "control plane" atau Vercel Edge Config, dengan resolver yang sama.

export const TENANT_COOKIE = 'rs_company'
export const CODE_PATTERN = /^[a-z0-9][a-z0-9-]{1,30}$/

const TenantSchema = z.object({
  code: z.string().regex(CODE_PATTERN),
  nama: z.string().min(1),
  url: z.url(),
  key: z.string().min(10),
  // Secret key project (sb_secret_…), HANYA server. Opsional: tanpa ini /master/user tidak bisa
  // membuat user / mengganti password, sisanya tetap jalan.
  secret: z.string().min(10).optional(),
})
export type Tenant = z.infer<typeof TenantSchema>

function registry(): Tenant[] {
  const raw = process.env.TENANTS
  if (!raw) throw new Error('TENANTS belum diisi di environment (lihat .env.example)')
  return z.array(TenantSchema).parse(JSON.parse(raw))
}

/** Cari company dari kode. Kode tidak valid / tidak terdaftar → null (tidak pernah throw ke user). */
export function findTenant(code: string | null | undefined): Tenant | null {
  if (!code || !CODE_PATTERN.test(code)) return null
  return registry().find((t) => t.code === code) ?? null
}

/** Nama cookie sesi Supabase per company, supaya sesi company berbeda tidak pernah tertukar. */
export const authCookieName = (t: Tenant) => `sb-${t.code}-auth-token`

/**
 * Opsi cookie sesi Supabase (pentest F-03): HttpOnly karena token hanya dibaca server (tidak ada Supabase
 * client di browser), Secure di production (http://localhost saat dev tetap jalan). Dipakai server & proxy.
 */
export const authCookieOptions = (t: Tenant) => ({
  name: authCookieName(t),
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
})

/** Token harus diterbitkan oleh Auth milik company ini (klaim iss). */
export const issuedBy = (t: Tenant, iss: unknown) =>
  typeof iss === 'string' && iss.replace(/\/+$/, '') === `${t.url.replace(/\/+$/, '')}/auth/v1`

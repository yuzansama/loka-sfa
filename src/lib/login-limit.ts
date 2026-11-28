import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * Batas percobaan login (pentest F-02): maks 5 gagal per email+IP dalam 15 menit.
 * Sengaja TANPA batas per IP saja (uji skalabilitas SC-02): operator seluler (CGNAT) dan WiFi kantor membuat
 * banyak sales berbagi satu IP, sehingga batas per IP mengunci sales yang password-nya benar.
 * Per email+IP juga mencegah penyerang mengunci akun sales lain dari IP-nya sendiri.
 * Company tanpa secret key / error database → tidak dibatasi (login tetap jalan).
 */
export const LIMIT = { windowMs: 15 * 60_000, perEmailIp: 5 }

export const overLimit = (emailIpFails: number) => emailIpFails >= LIMIT.perEmailIp

/**
 * Error sign-in yang berasal dari server sibuk (rate limit Supabase 429, 5xx, jaringan/time-out = status 0),
 * bukan dari password salah. Tidak dihitung ke batas percobaan (uji skalabilitas SC-06), supaya sales
 * dengan password benar tidak terkunci 15 menit saat login pagi ramai.
 */
export const serverBusy = (e: { status?: number }) => !e.status || e.status === 429 || e.status >= 500

/** IP klien dari header proxy Vercel (x-forwarded-for, entri pertama). */
export function clientIp(h: Headers) {
  return h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || 'unknown'
}

export async function loginBlocked(db: SupabaseClient | null, email: string, ip: string) {
  if (!db) return false
  const since = new Date(Date.now() - LIMIT.windowMs).toISOString()
  const { count, error } = await db.from('login_attempts').select('*', { count: 'exact', head: true }).eq('email', email).eq('ip', ip).gte('at', since)
  if (error) {
    console.error('login_attempts tidak bisa dibaca, batas login dilewati', error)
    return false
  }
  return overLimit(count ?? 0)
}

export async function recordFailure(db: SupabaseClient | null, email: string, ip: string) {
  if (!db) return
  await db.from('login_attempts').insert({ email, ip })
  // Bersihkan catatan lama milik email ini (tabel tidak tumbuh tanpa batas).
  await db.from('login_attempts').delete().eq('email', email).lt('at', new Date(Date.now() - 24 * 3600_000).toISOString())
}

export async function clearFailures(db: SupabaseClient | null, email: string, ip: string) {
  if (!db) return
  await db.from('login_attempts').delete().eq('email', email).eq('ip', ip)
}

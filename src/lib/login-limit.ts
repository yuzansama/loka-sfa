import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * Batas percobaan login (pentest F-02): maks 5 gagal per email+IP dan 30 gagal per IP dalam 15 menit.
 * Dihitung per email+IP (bukan per email saja) supaya penyerang tidak bisa mengunci akun sales lain
 * dari IP-nya sendiri. Company tanpa secret key / error database → tidak dibatasi (login tetap jalan).
 */
export const LIMIT = { windowMs: 15 * 60_000, perEmailIp: 5, perIp: 30 }

export const overLimit = (emailIpFails: number, ipFails: number) => emailIpFails >= LIMIT.perEmailIp || ipFails >= LIMIT.perIp

/** IP klien dari header proxy Vercel (x-forwarded-for, entri pertama). */
export function clientIp(h: Headers) {
  return h.get('x-forwarded-for')?.split(',')[0]?.trim() || h.get('x-real-ip') || 'unknown'
}

export async function loginBlocked(db: SupabaseClient | null, email: string, ip: string) {
  if (!db) return false
  const since = new Date(Date.now() - LIMIT.windowMs).toISOString()
  const [a, b] = await Promise.all([
    db.from('login_attempts').select('*', { count: 'exact', head: true }).eq('email', email).eq('ip', ip).gte('at', since),
    db.from('login_attempts').select('*', { count: 'exact', head: true }).eq('ip', ip).gte('at', since),
  ])
  if (a.error || b.error) {
    console.error('login_attempts tidak bisa dibaca, batas login dilewati', a.error ?? b.error)
    return false
  }
  return overLimit(a.count ?? 0, b.count ?? 0)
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

import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { getProfile } from '@/lib/auth'
import { ALASAN } from '@/lib/format'
import { clientFor, currentTenant } from '@/lib/supabase/server'

// Sinkron data yang dicatat offline (Fase 3b). URL tetap (bukan Server Action) supaya app yang
// ter-cache di HP tetap bisa mengirim setelah ada deploy baru.
// Satu request = satu langkah antrian. Semua langkah idempoten: kirim ulang tidak membuat data ganda.
// Client hanya menganggap berhasil kalau menerima JSON { ok: true }.

type Fail = 'auth' | 'mismatch' | 'invalid' | 'conflict' | 'rejected'
const fail = (code: Fail, message: string, status: number) => NextResponse.json({ ok: false, code, message }, { status })
const ok = (extra: Record<string, unknown> = {}) => NextResponse.json({ ok: true, ...extra })

const coord = (min: number, max: number) => z.number().min(min).max(max).nullable().optional()
const Base = z.object({ user_id: z.uuid(), company: z.string().min(1), visit_id: z.uuid(), outlet_nama: z.string().max(120).optional() })
const Op = z.discriminatedUnion('op', [
  Base.extend({
    op: z.literal('checkin'),
    outlet_id: z.uuid(),
    check_in: z.iso.datetime({ offset: true }),
    lat: coord(-90, 90),
    lng: coord(-180, 180),
  }),
  Base.extend({
    op: z.literal('checkout'),
    hasil: z.enum(['order', 'tidak']),
    items: z.array(z.object({ product_id: z.uuid(), qty: z.number().int().min(1).max(9999) })).max(200).default([]),
    alasan: z.enum(ALASAN).nullable().optional(),
    catatan: z.string().trim().max(300).nullable().optional(),
    check_out: z.iso.datetime({ offset: true }),
  }),
  Base.extend({ op: z.literal('cancel') }),
])

const MAX_FOTO = 1024 * 1024

export async function POST(req: Request) {
  const tenant = await currentTenant()
  const profile = tenant ? await getProfile() : null
  if (!tenant || !profile) return fail('auth', 'Sesi habis. Login ulang untuk menyinkronkan.', 401)
  if (profile.role !== 'sales') return fail('auth', 'Hanya akun sales yang bisa menyinkronkan kunjungan.', 403)
  const supabase = clientFor(tenant, await cookies())

  // Foto: multipart. Langkah lain: JSON.
  if ((req.headers.get('content-type') ?? '').startsWith('multipart/form-data')) {
    const fd = await req.formData()
    const base = Base.safeParse({ user_id: fd.get('user_id'), company: fd.get('company'), visit_id: fd.get('visit_id') })
    if (!base.success || fd.get('op') !== 'photo') return fail('invalid', 'Data foto tidak valid.', 400)
    if (base.data.user_id !== profile.id || base.data.company !== tenant.code) {
      return fail('mismatch', 'Data ini milik akun lain. Login dengan akun yang mencatatnya.', 409)
    }
    const foto = fd.get('foto')
    if (!(foto instanceof File) || foto.type !== 'image/jpeg' || foto.size === 0 || foto.size > MAX_FOTO) {
      return fail('rejected', 'File foto rusak atau terlalu besar. Ambil ulang foto toko.', 422)
    }
    const visitId = base.data.visit_id
    const { data: v } = await supabase.from('visits').select('foto_path, check_out').eq('id', visitId).maybeSingle()
    if (!v) return fail('conflict', 'Kunjungan belum tersinkron.', 409)
    if (v.foto_path && v.check_out) return ok() // sudah pernah terkirim
    const path = `${profile.id}/${visitId}/${crypto.randomUUID()}.jpg`
    const up = await supabase.storage.from('visit-photos').upload(path, foto, { contentType: 'image/jpeg' })
    if (up.error) return fail('conflict', 'Upload foto gagal, dicoba lagi nanti.', 503)
    const { error } = await supabase.rpc('set_visit_photo', { p_visit_id: visitId, p_path: path })
    if (error) return fail('rejected', error.message, 422)
    return ok()
  }

  let body: unknown
  try {
    body = await req.json()
  } catch {
    return fail('invalid', 'Data tidak valid.', 400)
  }
  const parsed = Op.safeParse(body)
  if (!parsed.success) return fail('invalid', parsed.error.issues[0].message, 400)
  const op = parsed.data
  if (op.user_id !== profile.id || op.company !== tenant.code) {
    return fail('mismatch', 'Data ini milik akun lain. Login dengan akun yang mencatatnya.', 409)
  }
  const own = () =>
    supabase.from('visits').select('id, check_out, total, hasil, alasan, visit_items(product_id, qty)').eq('id', op.visit_id).maybeSingle()
  /** Data offline bentrok dengan server: simpan untuk ditinjau supervisor/admin, antrian sales lanjut. */
  const review = async (jenis: 'checkout' | 'cancel', alasan: string, payload: Record<string, unknown>) => {
    const { error } = await supabase.rpc('submit_sync_review', {
      p_visit_id: op.visit_id,
      p_outlet_nama: op.outlet_nama ?? 'Outlet',
      p_jenis: jenis,
      p_alasan: alasan,
      p_payload: payload,
    })
    return error ? fail('rejected', 'Data bentrok dengan server dan gagal dikirim untuk ditinjau.', 422) : ok({ review: true })
  }

  if (op.op === 'checkin') {
    const coords = op.lat != null && op.lng != null ? { check_in_lat: op.lat, check_in_lng: op.lng } : {}
    const { error } = await supabase.from('visits').insert({
      id: op.visit_id,
      outlet_id: op.outlet_id,
      sales_id: profile.id,
      check_in_client: op.check_in,
      ...coords,
    })
    if (!error) return ok()
    if (error.code === '23505') {
      // Sudah pernah masuk (kirim ulang) → berhasil. Kalau bukan, berarti ada kunjungan aktif lain.
      if ((await own()).data) return ok()
      return fail('conflict', 'Masih ada kunjungan aktif lain. Selesaikan dulu kunjungan itu.', 409)
    }
    return fail('rejected', 'Check-in ditolak server (outlet mungkin sudah nonaktif).', 422)
  }

  if (op.op === 'checkout') {
    const { data: total, error } = await supabase.rpc('checkout_visit', {
      p_visit_id: op.visit_id,
      p_hasil: op.hasil,
      p_items: op.hasil === 'order' ? op.items : [],
      p_alasan: op.hasil === 'tidak' ? (op.alasan ?? null) : null,
      p_catatan: op.catatan ?? null,
      p_check_out: op.check_out,
    })
    if (!error) return ok({ total: Number(total) })
    const v = (await own()).data
    const payload = { hasil: op.hasil, items: op.hasil === 'order' ? op.items : [], alasan: op.alasan ?? null, catatan: op.catatan ?? null, check_out: op.check_out }
    if (!v) return review('checkout', 'Kunjungan sudah dibatalkan atau dihapus di server.', payload)
    if (v.check_out) {
      // Kirim ulang langkah yang sama → sudah tersinkron. Isi berbeda → bentrok, perlu ditinjau.
      if (sameCheckout(v, op)) return ok({ total: Number(v.total) })
      return review('checkout', 'Kunjungan ini sudah di-check-out di server dengan isi berbeda.', payload)
    }
    return fail('rejected', error.message, 422)
  }

  // cancel: hapus kunjungan aktif milik sendiri. Sudah tidak ada → dianggap berhasil.
  const { data: del } = await supabase.from('visits').delete().eq('id', op.visit_id).is('check_out', null).select('id')
  if (del?.length) return ok()
  const v = (await own()).data
  if (!v) return ok()
  return review('cancel', 'Kunjungan sudah di-check-out di server, tapi dibatalkan dari HP saat offline.', {})
}

/** Check-out di server sama dengan langkah offline ini (kirim ulang), dibandingkan hasil, alasan, dan item. */
function sameCheckout(
  v: { hasil: string | null; alasan: string | null; visit_items: { product_id: string; qty: number }[] },
  op: { hasil: string; alasan?: string | null; items: { product_id: string; qty: number }[] },
) {
  if (v.hasil !== op.hasil) return false
  if (op.hasil === 'tidak') return v.alasan === (op.alasan ?? null)
  const key = (list: { product_id: string; qty: number }[]) => {
    const m = new Map<string, number>()
    for (const i of list) m.set(i.product_id, (m.get(i.product_id) ?? 0) + i.qty)
    return [...m].sort(([a], [b]) => a.localeCompare(b)).join('|')
  }
  return key(v.visit_items) === key(op.items)
}

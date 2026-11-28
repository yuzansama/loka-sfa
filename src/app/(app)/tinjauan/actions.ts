'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { requireRole } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'

const go = (key: 'pesan' | 'ok', text: string): never => redirect(`/tinjauan?${key}=${encodeURIComponent(text)}`)

/** Terapkan (pakai data offline) atau Tolak (data server tetap). Keputusan dicatat dengan nama peninjau. */
export async function resolveReview(formData: FormData) {
  await requireRole('supervisor', 'admin')
  const parsed = z
    .object({ id: z.uuid(), keputusan: z.enum(['terapkan', 'tolak']), catatan: z.string().trim().max(300).optional() })
    .safeParse(Object.fromEntries(formData))
  if (!parsed.success) go('pesan', 'Data tidak valid')
  const { id, keputusan, catatan } = parsed.data!
  const supabase = await createClient()
  const { error } = await supabase.rpc('resolve_sync_review', {
    p_id: id,
    p_terapkan: keputusan === 'terapkan',
    p_catatan: catatan || null,
  })
  if (error) go('pesan', ['P0001', 'P0002'].includes(error.code) ? error.message : 'Gagal menyimpan keputusan')
  revalidatePath('/tinjauan')
  go('ok', keputusan === 'terapkan' ? 'Data offline diterapkan' : 'Data offline ditolak, data server tetap')
}

const TinjauSchema = z.object({
  id: z.uuid(),
  keputusan: z.enum(['setujui', 'tolak']),
  kode: z.string().trim().max(30).optional(),
  sales_id: z.preprocess((v) => (v === '' ? undefined : v), z.uuid().optional()),
  area: z.string().trim().max(60).optional(),
  hari: z.array(z.coerce.number().int().min(0).max(6)).max(7),
  catatan: z.string().trim().max(300).optional(),
})

/** Setujui toko baru dari sales (masuk rute) atau tolak dengan alasan. */
export async function tinjauOutlet(formData: FormData) {
  await requireRole('supervisor', 'admin')
  const parsed = TinjauSchema.safeParse({ ...Object.fromEntries(formData), hari: formData.getAll('hari') })
  if (!parsed.success) go('pesan', 'Data tidak valid')
  const v = parsed.data!
  if (v.keputusan === 'setujui' && !v.sales_id) go('pesan', 'Pilih sales penanggung jawab')
  if (v.keputusan === 'tolak' && !v.catatan) go('pesan', 'Tulis alasan penolakan di kolom catatan')
  const supabase = await createClient()
  const { error } = await supabase.rpc('tinjau_outlet', {
    p_id: v.id,
    p_setujui: v.keputusan === 'setujui',
    p_kode: v.kode || null,
    p_sales_id: v.sales_id ?? null,
    p_hari: v.hari,
    p_area: v.area || null,
    p_catatan: v.catatan || null,
  })
  if (error) go('pesan', error.code === '23505' ? 'Kode outlet sudah dipakai' : ['P0001', 'P0002'].includes(error.code) ? error.message : 'Gagal menyimpan keputusan')
  revalidatePath('/tinjauan')
  go('ok', v.keputusan === 'setujui' ? 'Toko disetujui dan masuk rute sales' : 'Pengajuan toko ditolak')
}

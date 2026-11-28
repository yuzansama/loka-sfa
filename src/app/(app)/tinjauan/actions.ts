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

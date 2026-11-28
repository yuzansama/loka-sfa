'use server'

import { redirect } from 'next/navigation'
import { z } from 'zod'
import { requireRole } from '@/lib/auth'
import { ALASAN } from '@/lib/format'
import { createClient } from '@/lib/supabase/server'

const ItemsSchema = z
  .array(z.object({ product_id: z.uuid(), qty: z.number().int().min(1).max(9999) }))
  .max(200)

const CheckoutSchema = z.discriminatedUnion('hasil', [
  z.object({
    visit_id: z.uuid(),
    hasil: z.literal('order'),
    items: z.string().transform((s, ctx) => {
      try {
        return ItemsSchema.parse(JSON.parse(s))
      } catch {
        ctx.addIssue({ code: 'custom', message: 'Data order tidak valid' })
        return z.NEVER
      }
    }),
    catatan: z.string().trim().max(300, { error: 'Catatan maksimal 300 karakter' }).optional(),
  }),
  z.object({
    visit_id: z.uuid(),
    hasil: z.literal('tidak'),
    alasan: z.enum(ALASAN, { error: 'Pilih alasan tanpa order' }),
    catatan: z.string().trim().max(300, { error: 'Catatan maksimal 300 karakter' }).optional(),
  }),
])

// Pesan dari RPC checkout_visit (raise exception) aman ditampilkan ke user.
const FRIENDLY = new Set(['P0001', 'P0002', '22001'])

export async function checkout(formData: FormData) {
  await requireRole('sales')
  const id = String(formData.get('visit_id') ?? '')
  const parsed = CheckoutSchema.safeParse(Object.fromEntries(formData))
  if (!parsed.success) redirect(`/kunjungan/${id}?pesan=${encodeURIComponent(parsed.error.issues[0].message)}`)
  const input = parsed.data

  const supabase = await createClient()
  // Total dihitung ulang di database dari harga & promo saat ini; client hanya kirim produk + qty.
  const { data: total, error } = await supabase.rpc('checkout_visit', {
    p_visit_id: input.visit_id,
    p_hasil: input.hasil,
    p_items: input.hasil === 'order' ? input.items : [],
    p_alasan: input.hasil === 'tidak' ? input.alasan : null,
    p_catatan: input.catatan || null,
  })
  if (error) {
    const msg = FRIENDLY.has(error.code) ? error.message : 'Check-out gagal. Coba lagi.'
    redirect(`/kunjungan/${input.visit_id}?pesan=${encodeURIComponent(msg)}`)
  }

  const ok =
    input.hasil === 'order'
      ? `Order tersimpan, total Rp ${new Intl.NumberFormat('id-ID').format(Number(total))}. Check-out selesai.`
      : 'Check-out tanpa order tersimpan.'
  redirect(`/rute?ok=${encodeURIComponent(ok)}`)
}

export async function cancelVisit(formData: FormData) {
  await requireRole('sales')
  const parsed = z.uuid().safeParse(formData.get('visit_id'))
  if (!parsed.success) redirect('/rute')

  const supabase = await createClient()
  // RLS: hanya pemilik & selama check_out masih kosong.
  const { data } = await supabase.from('visits').delete().eq('id', parsed.data).is('check_out', null).select('id')
  if (!data?.length) redirect(`/kunjungan/${parsed.data}?pesan=${encodeURIComponent('Check-in tidak bisa dibatalkan.')}`)
  redirect(`/rute?ok=${encodeURIComponent('Check-in dibatalkan.')}`)
}

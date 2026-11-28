'use server'

import { redirect } from 'next/navigation'
import { z } from 'zod'
import { requireRole } from '@/lib/auth'
import { createClient } from '@/lib/supabase/server'

const back = (pesan: string) => redirect(`/rute?pesan=${encodeURIComponent(pesan)}`)

/** Check-in: tanggal (WIB), jam & luar_rute diisi database (trigger), bukan client. */
export async function checkIn(formData: FormData) {
  const profile = await requireRole('sales')
  const parsed = z.object({ outlet_id: z.uuid({ error: 'Pilih outlet dulu' }) }).safeParse(Object.fromEntries(formData))
  if (!parsed.success) back(parsed.error.issues[0].message)

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('visits')
    .insert({ outlet_id: parsed.data!.outlet_id, sales_id: profile.id })
    .select('id')
    .single()

  if (error?.code === '23505') {
    const { data: active } = await supabase
      .from('visits')
      .select('id, outlets(nama)')
      .eq('sales_id', profile.id)
      .is('check_out', null)
      .maybeSingle()
    const nama = (active?.outlets as { nama?: string } | null)?.nama
    back(`Masih ada kunjungan aktif${nama ? ` di ${nama}` : ''}. Selesaikan atau batalkan dulu sebelum check-in outlet lain.`)
  }
  if (error || !data) back('Check-in gagal. Coba lagi.')
  redirect(`/kunjungan/${data!.id}`)
}

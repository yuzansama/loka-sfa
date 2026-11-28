'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { z } from 'zod'
import { requireRole } from '@/lib/auth'
import { TIPE_OUTLET } from '@/lib/format'
import { createClient } from '@/lib/supabase/server'

const opt = <T extends z.ZodType>(s: T) => z.preprocess((v) => (v === '' || v === null ? undefined : v), s.optional())
const go = (path: string, key: 'pesan' | 'ok', text: string): never => redirect(`${path}?${key}=${encodeURIComponent(text)}`)

const OutletSchema = z.object({
  id: opt(z.uuid()),
  kode: opt(z.string().trim().max(30)),
  nama: z.string().trim().min(1, { error: 'Nama outlet wajib diisi' }).max(120),
  area: z.string().trim().min(1, { error: 'Area wajib diisi' }).max(60),
  tipe: z.enum(TIPE_OUTLET, { error: 'Tipe outlet tidak valid' }),
  alamat: opt(z.string().trim().max(200)),
  lat: opt(z.coerce.number().min(-90).max(90)),
  lng: opt(z.coerce.number().min(-180).max(180)),
  hari: z.array(z.coerce.number().int().min(0).max(6)).max(7),
  sales_id: opt(z.uuid()),
  aktif: z.boolean(),
})

export async function saveOutlet(formData: FormData) {
  await requireRole('admin')
  const path = '/master/outlet'
  const parsed = OutletSchema.safeParse({
    ...Object.fromEntries(formData),
    hari: formData.getAll('hari'),
    aktif: formData.get('aktif') !== null || !formData.get('id'),
  })
  if (!parsed.success) go(path, 'pesan', parsed.error.issues[0].message)
  const { id, ...v } = parsed.data!
  const row = {
    kode: v.kode ?? null,
    nama: v.nama,
    area: v.area,
    tipe: v.tipe,
    alamat: v.alamat ?? null,
    lat: v.lat ?? null,
    lng: v.lng ?? null,
    hari: [...new Set(v.hari)].sort(),
    sales_id: v.sales_id ?? null,
    aktif: v.aktif,
  }

  const supabase = await createClient()
  const { error } = id
    ? await supabase.from('outlets').update(row).eq('id', id)
    : await supabase.from('outlets').insert(row)
  if (error) go(path, 'pesan', error.code === '23505' ? 'Kode outlet sudah dipakai' : 'Gagal menyimpan outlet')
  revalidatePath(path)
  go(path, 'ok', id ? `Outlet ${row.nama} diperbarui` : `Outlet ${row.nama} ditambahkan`)
}

/** Titik outlet diambil dari check-in pertama yang punya GPS (hanya kalau titik masih kosong). */
export async function pointFromFirstCheckIn(formData: FormData) {
  await requireRole('admin')
  const path = '/master/outlet'
  const id = z.uuid().safeParse(formData.get('id'))
  if (!id.success) go(path, 'pesan', 'Outlet tidak valid')
  const supabase = await createClient()
  const { data: v } = await supabase
    .from('visits')
    .select('check_in_lat, check_in_lng')
    .eq('outlet_id', id.data!)
    .not('check_in_lat', 'is', null)
    .order('check_in')
    .limit(1)
    .maybeSingle()
  if (!v) go(path, 'pesan', 'Belum ada check-in dengan lokasi GPS di outlet ini')
  const { data: o, error } = await supabase
    .from('outlets')
    .update({ lat: v!.check_in_lat, lng: v!.check_in_lng })
    .eq('id', id.data!)
    .is('lat', null)
    .select('nama')
    .maybeSingle()
  if (error) go(path, 'pesan', 'Gagal menyimpan titik outlet')
  if (!o) go(path, 'pesan', 'Titik outlet sudah diset sebelumnya')
  revalidatePath(path)
  go(path, 'ok', `Titik ${o!.nama} diambil dari check-in pertama`)
}

const ProductSchema = z.object({
  id: opt(z.uuid()),
  sku: z.string().trim().min(1, { error: 'SKU wajib diisi' }).max(30),
  nama: z.string().trim().min(1, { error: 'Nama produk wajib diisi' }).max(120),
  harga: z.coerce.number({ error: 'Harga tidak valid' }).min(0, { error: 'Harga tidak boleh negatif' }).max(1e11),
  promo: z.preprocess((v) => (v === '' ? 0 : v), z.coerce.number().min(0).max(90, { error: 'Promo maksimal 90%' })),
  aktif: z.boolean(),
})

export async function saveProduct(formData: FormData) {
  await requireRole('admin')
  const path = '/master/produk'
  const parsed = ProductSchema.safeParse({
    ...Object.fromEntries(formData),
    aktif: formData.get('aktif') !== null || !formData.get('id'),
  })
  if (!parsed.success) go(path, 'pesan', parsed.error.issues[0].message)
  const { id, promo, ...v } = parsed.data!
  const row = { ...v, promo_pct: promo }

  const supabase = await createClient()
  const { error } = id
    ? await supabase.from('products').update(row).eq('id', id)
    : await supabase.from('products').insert(row)
  if (error) go(path, 'pesan', error.code === '23505' ? 'SKU sudah dipakai' : 'Gagal menyimpan produk')
  revalidatePath(path)
  go(path, 'ok', id ? `Produk ${row.nama} diperbarui` : `Produk ${row.nama} ditambahkan`)
}

/** Nonaktifkan / aktifkan lagi. Tidak ada hapus permanen (riwayat kunjungan tetap utuh). */
export async function setAktif(formData: FormData) {
  await requireRole('admin')
  const parsed = z
    .object({ table: z.enum(['outlets', 'products']), id: z.uuid(), aktif: z.enum(['true', 'false']) })
    .safeParse(Object.fromEntries(formData))
  if (!parsed.success) redirect('/master/outlet')
  const { table, id, aktif } = parsed.data
  const path = table === 'outlets' ? '/master/outlet' : '/master/produk'

  const supabase = await createClient()
  const { error } = await supabase.from(table).update({ aktif: aktif === 'true' }).eq('id', id)
  if (error) go(path, 'pesan', 'Gagal mengubah status')
  revalidatePath(path)
  go(path, 'ok', aktif === 'true' ? 'Diaktifkan lagi' : 'Dinonaktifkan')
}

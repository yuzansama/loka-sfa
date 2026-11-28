'use server'

import { redirect } from 'next/navigation'
import { z } from 'zod'
import { requireRole } from '@/lib/auth'
import { TIPE_OUTLET } from '@/lib/format'
import { createClient } from '@/lib/supabase/server'

const opt = <T extends z.ZodType>(s: T) => z.preprocess((v) => (v === '' || v === null ? undefined : v), s.optional())
const back = (pesan: string): never => redirect(`/outlet/baru?pesan=${encodeURIComponent(pesan)}`)
const MAX_FOTO = 1024 * 1024 // sama dengan batas bucket outlet-photos

const Schema = z.object({
  nama: z.string().trim().min(1, { error: 'Nama toko wajib diisi' }).max(120),
  tipe: z.enum(TIPE_OUTLET, { error: 'Tipe toko tidak valid' }),
  area: z.string().trim().min(1, { error: 'Area wajib diisi' }).max(60),
  alamat: opt(z.string().trim().max(200)),
  lat: z.coerce.number({ error: 'Lokasi GPS wajib' }).min(-90).max(90),
  lng: z.coerce.number({ error: 'Lokasi GPS wajib' }).min(-180).max(180),
  akurasi: z.coerce.number().max(50, { error: 'Akurasi GPS kurang. Tunggu sampai 50 m atau lebih baik.' }),
  pemilik_nama: opt(z.string().trim().max(80)),
  pemilik_hp: opt(z.string().trim().regex(/^[0-9+\-\s]{6,20}$/, { error: 'Nomor HP pemilik tidak valid' })),
  persetujuan: z.boolean(),
})

// Pesan dari RPC (raise exception) aman ditampilkan ke user.
const FRIENDLY = new Set(['P0001', 'P0002'])

/** Sales mengajukan toko partner baru: foto ke storage, lalu ajukan_outlet (status 'diajukan'). */
export async function ajukanOutlet(formData: FormData) {
  const profile = await requireRole('sales')
  const parsed = Schema.safeParse({ ...Object.fromEntries(formData), persetujuan: formData.get('persetujuan') === 'on' })
  if (!parsed.success) back(parsed.error.issues[0].message)
  const v = parsed.data!
  if (!v.persetujuan && (v.pemilik_nama || v.pemilik_hp)) back('Centang persetujuan pemilik, atau kosongkan data pemilik')
  const foto = formData.get('foto')
  if (!(foto instanceof File) || foto.type !== 'image/jpeg' || foto.size === 0 || foto.size > MAX_FOTO) back('Ambil foto tampak depan toko dulu')

  const supabase = await createClient()
  const id = crypto.randomUUID()
  const path = `${profile.id}/${id}.jpg`
  const { error: upErr } = await supabase.storage.from('outlet-photos').upload(path, foto as File, { contentType: 'image/jpeg' })
  if (upErr) back('Upload foto gagal. Periksa sinyal lalu coba lagi.')
  const { error } = await supabase.rpc('ajukan_outlet', {
    p_id: id,
    p_nama: v.nama,
    p_tipe: v.tipe,
    p_area: v.area,
    p_alamat: v.alamat ?? null,
    p_lat: v.lat,
    p_lng: v.lng,
    p_akurasi: v.akurasi,
    p_foto: path,
    p_pemilik_nama: v.persetujuan ? (v.pemilik_nama ?? null) : null,
    p_pemilik_hp: v.persetujuan ? (v.pemilik_hp ?? null) : null,
    p_persetujuan: v.persetujuan,
  })
  // ponytail: foto dari pengajuan yang gagal tetap di storage (sales tidak punya izin hapus); bersihkan berkala kalau menumpuk.
  if (error) back(FRIENDLY.has(error.code) ? error.message : 'Pengajuan gagal disimpan. Coba lagi.')
  redirect(`/outlet/baru?ok=${encodeURIComponent(`${v.nama} diajukan. Toko masuk rute setelah disetujui supervisor/admin.`)}`)
}

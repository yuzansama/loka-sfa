import { cookies } from 'next/headers'
import { z } from 'zod'
import { getProfile } from '@/lib/auth'
import { toCsv } from '@/lib/csv'
import { datesBetween, timeWIB } from '@/lib/format'
import { fetchAll } from '@/lib/supabase/fetch-all'
import { clientFor, currentTenant } from '@/lib/supabase/server'

// Export laporan (Fase 4): kunjungan atau baris order per produk, untuk rentang tanggal & filter dashboard.
// Hanya supervisor / admin. Data dibaca dengan sesi user (RLS tetap berlaku).

const ISO = /^\d{4}-\d{2}-\d{2}$/
const Params = z.object({
  jenis: z.enum(['kunjungan', 'order']),
  dari: z.string().regex(ISO),
  sampai: z.string().regex(ISO),
  sales: z.uuid().optional(),
  area: z.string().max(60).optional(),
})
const MAX_HARI = 366

type Visit = {
  id: string
  tanggal: string
  check_in: string
  check_out: string | null
  hasil: 'order' | 'tidak' | null
  alasan: string | null
  catatan: string | null
  total: number
  luar_rute: boolean
  jarak_m: number | null
  check_in_lat: number | null
  foto_path: string | null
  created_at: string
  jam_dikoreksi: boolean
  outlets: { kode: string | null; nama: string; area: string; tipe: string } | null
  profiles: { nama: string } | null
  visit_items: { nama_snapshot: string; harga_snapshot: number; disc_pct: number; qty: number; subtotal: number; products: { sku: string } | null }[]
}

const text = (msg: string, status: number) => new Response(msg, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } })

export async function GET(req: Request) {
  const tenant = await currentTenant()
  const profile = tenant ? await getProfile() : null
  if (!tenant || !profile) return text('Sesi habis. Login ulang.', 401)
  if (profile.role === 'sales') return text('Hanya supervisor dan admin yang bisa mengunduh laporan.', 403)

  const parsed = Params.safeParse(Object.fromEntries(new URL(req.url).searchParams))
  if (!parsed.success) return text('Parameter laporan tidak valid.', 400)
  const { jenis, dari, sampai, sales, area } = parsed.data
  if (dari > sampai || datesBetween(dari, sampai).length > MAX_HARI) return text(`Rentang tanggal maksimal ${MAX_HARI} hari.`, 400)

  const supabase = clientFor(tenant, await cookies())
  const rows = (await fetchAll((from, to) => {
    let q = supabase
      .from('visits')
      .select(
        'id, tanggal, check_in, check_out, hasil, alasan, catatan, total, luar_rute, jarak_m, check_in_lat, foto_path, created_at, jam_dikoreksi, ' +
          'outlets!inner(kode, nama, area, tipe), profiles(nama), visit_items(nama_snapshot, harga_snapshot, disc_pct, qty, subtotal, products(sku))',
      )
      .gte('tanggal', dari)
      .lte('tanggal', sampai)
      .order('check_in')
      .order('id')
    if (sales) q = q.eq('sales_id', sales)
    if (area) q = q.eq('outlets.area', area)
    return q.range(from, to)
  })) as unknown as Visit[]

  const csv =
    jenis === 'kunjungan'
      ? toCsv(
          [
            'Tanggal', 'Check-in', 'Check-out', 'Durasi (menit)', 'Sales', 'Kode outlet', 'Outlet', 'Area', 'Tipe', 'Luar rute',
            'Hasil', 'Alasan tanpa order', 'Total (Rp)', 'Jumlah item', 'Catatan', 'Jarak ke outlet (m)', 'Lokasi GPS', 'Foto',
            'Dicatat offline', 'Jam HP dikoreksi',
          ],
          rows.map((v) => [
            v.tanggal,
            timeWIB(v.check_in),
            v.check_out ? timeWIB(v.check_out) : '',
            v.check_out ? Math.round((Date.parse(v.check_out) - Date.parse(v.check_in)) / 60000) : null,
            v.profiles?.nama,
            v.outlets?.kode,
            v.outlets?.nama,
            v.outlets?.area,
            v.outlets?.tipe,
            v.luar_rute,
            v.hasil === 'order' ? 'Order' : v.hasil === 'tidak' ? 'Tanpa order' : 'Belum check-out',
            v.alasan,
            Number(v.total),
            v.visit_items.reduce((s, i) => s + i.qty, 0),
            v.catatan,
            v.jarak_m,
            v.check_in_lat !== null,
            Boolean(v.foto_path),
            Date.parse(v.created_at) - Date.parse(v.check_in) > 5 * 60000,
            v.jam_dikoreksi,
          ]),
        )
      : toCsv(
          ['Tanggal', 'Check-out', 'Sales', 'Kode outlet', 'Outlet', 'Area', 'SKU', 'Produk', 'Qty', 'Harga (Rp)', 'Diskon (%)', 'Subtotal (Rp)'],
          rows
            .filter((v) => v.hasil === 'order')
            .flatMap((v) =>
              v.visit_items.map((i) => [
                v.tanggal,
                v.check_out ? timeWIB(v.check_out) : '',
                v.profiles?.nama,
                v.outlets?.kode,
                v.outlets?.nama,
                v.outlets?.area,
                i.products?.sku,
                i.nama_snapshot,
                i.qty,
                Number(i.harga_snapshot),
                Number(i.disc_pct),
                Number(i.subtotal),
              ]),
            ),
        )

  const name = `rutesales-${jenis}-${tenant.code}-${dari}_${sampai}.csv`
  return new Response(csv, {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${name}"`,
      'cache-control': 'no-store',
    },
  })
}

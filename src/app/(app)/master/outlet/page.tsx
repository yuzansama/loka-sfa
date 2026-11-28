import Link from 'next/link'
import { requireRole } from '@/lib/auth'
import { HARI, TIPE_OUTLET, longDate, timeWIB } from '@/lib/format'
import { createClient } from '@/lib/supabase/server'
import { pointFromFirstCheckIn, saveOutlet } from '../actions'
import { ItemRow, MasterHeader } from '../MasterHeader'

export const metadata = { title: 'Master outlet · RuteSales SFA' }

type Outlet = {
  id: string
  kode: string | null
  nama: string
  area: string
  tipe: string
  alamat: string | null
  lat: number | null
  lng: number | null
  hari: number[]
  sales_id: string | null
  aktif: boolean
}

const HARI_URUT = [1, 2, 3, 4, 5, 6, 0] // Sen … Min

export default async function OutletPage({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  await requireRole('admin')
  const sp = await searchParams
  const supabase = await createClient()
  const [{ data: outlets }, { data: sales }] = await Promise.all([
    supabase.from('outlets').select('id, kode, nama, area, tipe, alamat, lat, lng, hari, sales_id, aktif')
      .eq('status', 'aktif') // pengajuan toko baru ditinjau di /tinjauan
      .order('aktif', { ascending: false }).order('nama'),
    supabase.from('profiles').select('id, nama').eq('role', 'sales').eq('aktif', true).order('nama'),
  ])
  const list = (outlets ?? []) as Outlet[]
  const salesName = new Map((sales ?? []).map((s) => [s.id as string, s.nama as string]))
  const edit = list.find((o) => o.id === sp.edit)
  // Outlet tanpa titik: tawarkan lokasi check-in pertama yang punya GPS sebagai titik outlet.
  const { data: firstFix } =
    edit && edit.lat === null
      ? await supabase
          .from('visits')
          .select('tanggal, check_in, check_in_lat, check_in_lng, profiles(nama)')
          .eq('outlet_id', edit.id)
          .not('check_in_lat', 'is', null)
          .order('check_in')
          .limit(1)
          .maybeSingle()
      : { data: null }
  const fixBy = (firstFix?.profiles as unknown as { nama?: string } | null)?.nama

  return (
    <section className="page">
      <MasterHeader active="outlet" sp={sp} />
      <div className="mt-6 grid items-start gap-7 min-[900px]:grid-cols-2">
        <div>
          <h2 className="h2 mb-3">{edit ? `Ubah ${edit.nama}` : 'Outlet'}</h2>
          <form key={edit?.id ?? 'baru'} action={saveOutlet} className="panel grid grid-cols-2 gap-3 p-4">
            {edit && <input type="hidden" name="id" value={edit.id} />}
            <label className="label col-span-2">
              Nama outlet
              <input className="input" name="nama" required placeholder="Toko Berkah Jaya" defaultValue={edit?.nama} />
            </label>
            <label className="label">
              Area
              <input className="input" name="area" required placeholder="Kaliwates" defaultValue={edit?.area} />
            </label>
            <label className="label">
              Tipe
              <select className="input" name="tipe" defaultValue={edit?.tipe ?? TIPE_OUTLET[0]}>
                {TIPE_OUTLET.map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
            </label>
            <label className="label col-span-2">
              Alamat
              <input className="input" name="alamat" defaultValue={edit?.alamat ?? ''} />
            </label>
            <label className="label">
              Kode
              <input className="input" name="kode" placeholder="OT-009" defaultValue={edit?.kode ?? ''} />
            </label>
            <label className="label">
              Sales pemegang
              <select className="input" name="sales_id" defaultValue={edit?.sales_id ?? ''}>
                <option value="">Belum di-assign</option>
                {(sales ?? []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.nama}
                  </option>
                ))}
              </select>
            </label>
            <label className="label">
              Latitude
              <input className="input" name="lat" inputMode="decimal" placeholder="-8.1724" defaultValue={edit?.lat ?? ''} />
            </label>
            <label className="label">
              Longitude
              <input className="input" name="lng" inputMode="decimal" placeholder="113.6995" defaultValue={edit?.lng ?? ''} />
            </label>
            {firstFix && (
              <div className="col-span-2 grid gap-2 rounded-[12px] bg-pale p-3 text-[13px]">
                <p className="text-mute">
                  Titik outlet belum diset. Check-in pertama dengan GPS: {longDate(firstFix.tanggal)} {timeWIB(firstFix.check_in)}
                  {fixBy ? ` oleh ${fixBy}` : ''} (
                  {firstFix.check_in_lat.toFixed(5)}, {firstFix.check_in_lng.toFixed(5)}).
                </p>
                <button formAction={pointFromFirstCheckIn} formNoValidate className="btn btn-soft justify-self-start">
                  Pakai lokasi check-in ini
                </button>
              </div>
            )}
            <fieldset className="col-span-2">
              <legend className="mb-[6px] text-[13px] text-mute">Hari kunjungan</legend>
              <div className="flex flex-wrap gap-[6px]">
                {HARI_URUT.map((d) => (
                  <label
                    key={d}
                    className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-line bg-panel2 px-3 text-[14px] has-[:checked]:border-blue"
                  >
                    <input type="checkbox" name="hari" value={d} defaultChecked={edit?.hari.includes(d)} className="size-[13px] accent-blue" />
                    {HARI[d]}
                  </label>
                ))}
              </div>
            </fieldset>
            {edit && (
              <label className="col-span-2 flex min-h-11 items-center gap-2 text-[14px]">
                <input type="checkbox" name="aktif" defaultChecked={edit.aktif} className="size-4 accent-blue" />
                Aktif
              </label>
            )}
            <button className="btn btn-primary col-span-2">{edit ? 'Simpan perubahan' : 'Tambah outlet'}</button>
            {edit && (
              <Link href="/master/outlet" className="btn btn-soft col-span-2">
                Batal
              </Link>
            )}
          </form>
        </div>

        <div>
          <h2 className="h2 mb-1">Daftar outlet</h2>
          <ul>
            {list.map((o) => (
              <ItemRow
                key={o.id}
                table="outlets"
                id={o.id}
                aktif={o.aktif}
                title={o.nama}
                meta={[
                  o.kode,
                  o.area,
                  HARI_URUT.filter((d) => o.hari.includes(d)).map((d) => HARI[d]).join(', ') || 'tanpa jadwal',
                  o.sales_id ? salesName.get(o.sales_id) ?? 'sales nonaktif' : 'belum di-assign',
                  o.lat === null && 'titik belum diset',
                ]
                  .filter(Boolean)
                  .join(' · ')}
                editHref={`/master/outlet?edit=${o.id}`}
              />
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}

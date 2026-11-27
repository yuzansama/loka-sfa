import Link from 'next/link'
import { requireRole } from '@/lib/auth'
import { rupiah } from '@/lib/format'
import { createClient } from '@/lib/supabase/server'
import { saveProduct } from '../actions'
import { ItemRow, MasterHeader } from '../MasterHeader'

export const metadata = { title: 'Master produk · RuteSales SFA' }

type Product = { id: string; sku: string; nama: string; harga: number; promo_pct: number; aktif: boolean }

export default async function ProdukPage({ searchParams }: { searchParams: Promise<Record<string, string | string[]>> }) {
  await requireRole('admin')
  const sp = await searchParams
  const supabase = await createClient()
  const { data } = await supabase
    .from('products')
    .select('id, sku, nama, harga, promo_pct, aktif')
    .order('aktif', { ascending: false })
    .order('nama')
  const list = (data ?? []) as Product[]
  const edit = list.find((p) => p.id === sp.edit)

  return (
    <section className="page">
      <MasterHeader active="produk" sp={sp} />
      <div className="mt-6 grid items-start gap-7 min-[900px]:grid-cols-2">
        <div>
          <h2 className="h2 mb-3">{edit ? `Ubah ${edit.nama}` : 'Produk & harga'}</h2>
          <form key={edit?.id ?? 'baru'} action={saveProduct} className="panel grid grid-cols-2 gap-3 p-4">
            {edit && <input type="hidden" name="id" value={edit.id} />}
            <label className="label">
              SKU
              <input className="input" name="sku" required placeholder="MN-001" defaultValue={edit?.sku} />
            </label>
            <label className="label">
              Nama produk
              <input className="input" name="nama" required defaultValue={edit?.nama} />
            </label>
            <label className="label">
              Harga (Rp)
              <input className="input" name="harga" type="number" min={0} step={1} required defaultValue={edit ? Number(edit.harga) : ''} />
            </label>
            <label className="label">
              Promo (%)
              <input className="input" name="promo" type="number" min={0} max={90} step={0.01} defaultValue={edit ? Number(edit.promo_pct) : 0} />
            </label>
            {edit && (
              <label className="col-span-2 flex min-h-11 items-center gap-2 text-[14px]">
                <input type="checkbox" name="aktif" defaultChecked={edit.aktif} className="size-4 accent-blue" />
                Aktif
              </label>
            )}
            <button className="btn btn-primary col-span-2">{edit ? 'Simpan perubahan' : 'Tambah produk'}</button>
            {edit && (
              <Link href="/master/produk" className="btn btn-soft col-span-2">
                Batal
              </Link>
            )}
          </form>
        </div>

        <div>
          <h2 className="h2 mb-1">Daftar produk</h2>
          <ul>
            {list.map((p) => (
              <ItemRow
                key={p.id}
                table="products"
                id={p.id}
                aktif={p.aktif}
                title={p.nama}
                meta={[p.sku, rupiah(Number(p.harga)), Number(p.promo_pct) > 0 && `promo ${Number(p.promo_pct)}%`].filter(Boolean).join(' · ')}
                editHref={`/master/produk?edit=${p.id}`}
              />
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}

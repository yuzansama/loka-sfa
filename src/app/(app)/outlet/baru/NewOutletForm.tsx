'use client'

import { useEffect, useRef, useState, useSyncExternalStore, useTransition } from 'react'
import { compress } from '@/components/PhotoCapture'
import { TIPE_OUTLET } from '@/lib/format'

const MAX_AKURASI = 50 // meter; sama dengan batas di database
const IZIN_DITOLAK =
  'Lokasi belum didapat. Pastikan GPS aktif dan izin lokasi diberikan (di aplikasi Android: Pengaturan → Aplikasi → RuteSales SFA → Izin → Lokasi).'
type Fix = { lat: number; lng: number; acc: number }

/**
 * Form toko partner baru. GPS dipantau terus (watchPosition) dan titik dengan akurasi terbaik dipakai;
 * kirim baru aktif kalau akurasi ≤ 50 m dan foto sudah diambil.
 */
export function NewOutletForm({ action, area }: { action: (fd: FormData) => Promise<void>; area: string }) {
  const [fix, setFix] = useState<Fix | null>(null)
  const [gpsError, setGpsError] = useState<string | null>(null)
  const [slow, setSlow] = useState(false)
  const [foto, setFoto] = useState<Blob | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [fotoError, setFotoError] = useState<string | null>(null)
  const [owner, setOwner] = useState(false)
  const [pending, start] = useTransition()
  const fileInput = useRef<HTMLInputElement>(null)

  const hasGps = useSyncExternalStore(
    () => () => {},
    () => 'geolocation' in navigator,
    () => true,
  )

  useEffect(() => {
    if (!hasGps) return
    const id = navigator.geolocation.watchPosition(
      (p) => {
        setGpsError(null)
        const next = { lat: p.coords.latitude, lng: p.coords.longitude, acc: p.coords.accuracy }
        setFix((cur) => (!cur || next.acc <= cur.acc ? next : cur))
      },
      (e) => setGpsError(e.code === e.PERMISSION_DENIED ? IZIN_DITOLAK : 'Lokasi belum didapat. Pastikan GPS aktif.'),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 30_000 },
    )
    // Di aplikasi Android, izin yang ditolak bisa tidak pernah memanggil callback (ACK D-05): beri tahu setelah 20 detik.
    const t = setTimeout(() => setSlow(true), 20_000)
    return () => {
      navigator.geolocation.clearWatch(id)
      clearTimeout(t)
    }
  }, [hasGps])

  useEffect(() => () => void (preview && URL.revokeObjectURL(preview)), [preview])

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setFotoError(null)
    const blob = await compress(file)
    if (!blob) return setFotoError('Foto tidak bisa diproses. Coba ambil ulang.')
    setFoto(blob)
    setPreview(URL.createObjectURL(blob))
  }

  const gpsOk = fix !== null && fix.acc <= MAX_AKURASI
  const ready = gpsOk && foto !== null

  function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!ready || pending) return
    const fd = new FormData(e.currentTarget)
    fd.set('lat', String(fix.lat))
    fd.set('lng', String(fix.lng))
    fd.set('akurasi', String(Math.round(fix.acc * 10) / 10))
    fd.set('foto', new File([foto], 'toko.jpg', { type: 'image/jpeg' }))
    start(() => action(fd))
  }

  return (
    <form onSubmit={onSubmit} className="grid gap-4">
      <div className="panel grid gap-3 p-4">
        <label className="label">
          Nama toko
          <input className="input" name="nama" required maxLength={120} placeholder="Toko Berkah Jaya" />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="label">
            Tipe
            <select className="input" name="tipe" defaultValue={TIPE_OUTLET[0]}>
              {TIPE_OUTLET.map((t) => (
                <option key={t}>{t}</option>
              ))}
            </select>
          </label>
          <label className="label">
            Area
            <input className="input" name="area" required maxLength={60} defaultValue={area} placeholder="Kaliwates" />
          </label>
        </div>
        <label className="label">
          Alamat
          <input className="input" name="alamat" maxLength={200} placeholder="Jl. Gajah Mada 10" />
        </label>
      </div>

      <div className="panel grid gap-2 p-4" aria-live="polite">
        <p className="text-[14px] font-bold">Lokasi toko (GPS)</p>
        {!hasGps || gpsError ? (
          <p className="text-[13px] font-semibold text-verm">{gpsError ?? 'HP ini tidak mendukung GPS.'}</p>
        ) : !fix ? (
          slow ? (
            <p className="text-[13px] font-semibold text-verm">{IZIN_DITOLAK}</p>
          ) : (
            <p className="text-[13px] text-mute">Mencari lokasi… Berdiri di depan toko, di luar bangunan.</p>
          )
        ) : (
          <>
            <p className={`text-[14px] font-semibold ${gpsOk ? 'text-green' : 'text-orange'}`}>
              {gpsOk ? '✓' : '…'} Akurasi ± {Math.round(fix.acc)} m{gpsOk ? '' : ` (tunggu sampai ≤ ${MAX_AKURASI} m)`}
            </p>
            <p className="text-[12px] text-mute tabular-nums">
              {fix.lat.toFixed(6)}, {fix.lng.toFixed(6)}
            </p>
          </>
        )}
      </div>

      <div className="panel grid gap-3 p-4">
        <p className="text-[14px] font-bold">Foto tampak depan toko</p>
        {preview && (
          // eslint-disable-next-line @next/next/no-img-element -- blob lokal, bukan aset Next
          <img src={preview} alt="Foto toko yang akan dikirim" className="max-h-56 w-full rounded-[12px] object-cover" />
        )}
        <input ref={fileInput} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} onChange={onPick} aria-hidden="true" />
        <button type="button" className={`btn ${foto ? 'btn-soft' : 'btn-primary'} w-full`} onClick={() => fileInput.current?.click()}>
          {foto ? 'Ambil ulang foto' : 'Ambil foto toko'}
        </button>
        {fotoError && (
          <p role="alert" className="text-[13px] font-semibold text-verm">
            {fotoError}
          </p>
        )}
      </div>

      <div className="panel grid gap-3 p-4">
        <label className="flex items-start gap-2 text-[14px]">
          <input type="checkbox" name="persetujuan" className="mt-1 size-4 accent-blue" checked={owner} onChange={(e) => setOwner(e.target.checked)} />
          <span>Pemilik setuju nama dan nomor HP-nya dicatat (opsional)</span>
        </label>
        {owner && (
          <div className="grid grid-cols-2 gap-3">
            <label className="label">
              Nama pemilik
              <input className="input" name="pemilik_nama" maxLength={80} />
            </label>
            <label className="label">
              No. HP pemilik
              <input className="input" name="pemilik_hp" inputMode="tel" maxLength={20} placeholder="0812…" />
            </label>
          </div>
        )}
      </div>

      <button className="btn btn-primary w-full" disabled={!ready || pending}>
        {pending ? 'Mengirim…' : ready ? 'Ajukan toko' : !gpsOk ? 'Menunggu lokasi GPS…' : 'Ambil foto dulu'}
      </button>
    </form>
  )
}

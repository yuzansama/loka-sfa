'use client'

import { useRef, useState, useTransition } from 'react'

const MAX_SIDE = 1280
const QUALITY = 0.7
const MAX_BYTES = 1024 * 1024

/** Perkecil foto ke maks 1280 px, JPEG ~0.7. Gagal → null (foto asli tidak pernah dikirim). */
export async function compress(file: File): Promise<Blob | null> {
  try {
    const img = await createImageBitmap(file, { imageOrientation: 'from-image' })
    const scale = Math.min(1, MAX_SIDE / Math.max(img.width, img.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(img.width * scale)
    canvas.height = Math.round(img.height * scale)
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
    img.close()
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', QUALITY))
    return blob && blob.size <= MAX_BYTES ? blob : null
  } catch {
    return null
  }
}

/** Ambil foto toko dengan kamera belakang, kompres di HP, lalu upload lewat server action. */
export function PhotoCapture({
  visitId,
  action,
  label,
  variant = 'primary',
}: {
  visitId: string
  action: (fd: FormData) => Promise<void>
  label: string
  variant?: 'primary' | 'soft'
}) {
  const input = useRef<HTMLInputElement>(null)
  const [error, setError] = useState<string | null>(null)
  const [working, setWorking] = useState(false)
  const [pending, start] = useTransition()
  const busy = working || pending

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = '' // pilih file yang sama lagi tetap memicu onChange
    if (!file) return
    setError(null)
    setWorking(true)
    const blob = await compress(file)
    setWorking(false)
    if (!blob) return setError('Foto tidak bisa diproses. Coba ambil ulang.')
    const fd = new FormData()
    fd.set('visit_id', visitId)
    fd.set('foto', new File([blob], 'toko.jpg', { type: 'image/jpeg' }))
    start(() => action(fd))
  }

  return (
    <div className="grid gap-2">
      <input ref={input} type="file" accept="image/*" capture="environment" className="sr-only" tabIndex={-1} onChange={onPick} aria-hidden="true" />
      <button
        type="button"
        className={`btn ${variant === 'primary' ? 'btn-primary' : 'btn-soft'} w-full`}
        disabled={busy}
        onClick={() => input.current?.click()}
      >
        {working ? 'Memproses foto…' : pending ? 'Mengunggah foto…' : label}
      </button>
      {error && (
        <p role="alert" className="text-[13px] font-semibold text-verm">
          {error}
        </p>
      )}
    </div>
  )
}

'use client'

import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { kvGet, kvSet, OFFLINE_EVENT, queueAll, wipe, type QueueItem } from '@/lib/offline/store'
import { discardBlocked, flush, type SyncResult } from '@/lib/offline/sync'

const LABEL: Record<QueueItem['op'], string> = { checkin: 'check-in', photo: 'foto', checkout: 'check-out', cancel: 'batal check-in' }

/**
 * Status antrian offline: "N belum tersinkron", tombol sinkron, langkah yang ditolak server,
 * dan catatan hasil sinkron. Sinkron otomatis saat dibuka, saat online lagi, dan saat app kembali
 * ke depan (tidak mengandalkan navigator.onLine saja). Juga menahan logout selama antrian belum kosong.
 */
export function SyncStatus({ refreshOnDone = true, lockOnline = true }: { refreshOnDone?: boolean; lockOnline?: boolean }) {
  const router = useRouter()
  const [items, setItems] = useState<QueueItem[]>([])
  const [notices, setNotices] = useState<string[]>([])
  const [last, setLast] = useState<SyncResult | null>(null)
  const [busy, setBusy] = useState(false)
  // Jumlah antrian terakhir, dibaca sinkron saat logout (event submit tidak bisa ditahan setelah await).
  const pending = useRef(0)

  const load = useCallback(async () => {
    const all = (await queueAll()).sort((a, b) => a.seq! - b.seq!)
    pending.current = all.length
    setItems(all)
    setNotices((await kvGet<string[]>('notices')) ?? [])
  }, [])

  const run = useCallback(async () => {
    setBusy(true)
    const before = (await queueAll()).length
    const res = await flush()
    setLast(res)
    setBusy(false)
    await load()
    if (refreshOnDone && before > 0 && (res.state === 'done' || (await queueAll()).length < before)) router.refresh()
  }, [load, refreshOnDone, router])

  useEffect(() => {
    // Simpan data offline seawet mungkin (antrian foto hanya ada di HP).
    navigator.storage?.persist?.().catch(() => {})
    const onVisible = () => document.visibilityState === 'visible' && run()
    const onChanged = () => load()
    const t = setTimeout(run, 0)
    window.addEventListener('online', run)
    window.addEventListener(OFFLINE_EVENT, onChanged)
    document.addEventListener('visibilitychange', onVisible)
    // Logout: tahan kalau antrian belum kosong; kalau kosong, hapus data user dari HP.
    const onSubmit = (e: SubmitEvent) => {
      if (!(e.target as HTMLFormElement).hasAttribute('data-logout')) return
      if (pending.current > 0) {
        e.preventDefault()
        alert('Masih ada data kunjungan yang belum tersinkron. Sinkronkan dulu sebelum keluar, supaya data tidak hilang.')
      } else {
        void wipe()
      }
    }
    document.addEventListener('submit', onSubmit, true)
    return () => {
      clearTimeout(t)
      window.removeEventListener('online', run)
      window.removeEventListener(OFFLINE_EVENT, onChanged)
      document.removeEventListener('visibilitychange', onVisible)
      document.removeEventListener('submit', onSubmit, true)
    }
  }, [load, run])

  // Antrian belum kosong: check-in / check-out online dikunci supaya urutan data tetap benar.
  useEffect(() => {
    if (lockOnline && items.length) document.documentElement.dataset.syncPending = ''
    else delete document.documentElement.dataset.syncPending
  }, [items.length, lockOnline])

  const blocked = items.find((i) => i.error)
  if (!items.length && !notices.length) return null

  return (
    <div role="status" className="panel mb-4 grid gap-2 border-l-4 border-l-sun px-4 py-3 text-[14px]">
      {items.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-semibold">
            {items.length} data belum tersinkron
            <span className="block text-[12px] font-normal text-mute">
              {[...new Set(items.map((i) => i.outlet_nama))].join(', ')}
            </span>
          </p>
          <button type="button" className="btn btn-primary" onClick={run} disabled={busy}>
            {busy ? 'Menyinkronkan…' : 'Sinkronkan'}
          </button>
        </div>
      )}
      {last?.state === 'stopped' && !blocked && <p className="text-[13px] text-mute">{last.message}</p>}
      {blocked && (
        <div className="grid gap-2 rounded-[12px] bg-pale p-3">
          <p className="text-[13px]">
            <strong>Ditolak server</strong> ({LABEL[blocked.op]} {blocked.outlet_nama}): {blocked.error!.message}
          </p>
          <button
            type="button"
            className="btn btn-soft justify-self-start"
            onClick={async () => {
              if (!confirm(`Buang ${LABEL[blocked.op]} ${blocked.outlet_nama}${blocked.op === 'checkin' ? ' beserta foto & order kunjungan itu' : ''}? Data ini tidak bisa dikembalikan.`)) return
              await discardBlocked(blocked)
              await run()
            }}
          >
            Buang data ini & lanjutkan
          </button>
        </div>
      )}
      {notices.map((n, i) => (
        <p key={i} className="text-[13px] text-mute">
          {n}
        </p>
      ))}
      {notices.length > 0 && !items.length && (
        <button
          type="button"
          className="btn btn-soft justify-self-start"
          onClick={async () => {
            await kvSet('notices', [])
            setNotices([])
          }}
        >
          Tutup
        </button>
      )}
    </div>
  )
}

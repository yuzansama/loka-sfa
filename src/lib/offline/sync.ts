import { rupiah } from '../format'
import { kvGet, kvSet, notifyChanged, queueAll, queueDel, queuePut, type QueueItem } from './store'

export type SyncResult =
  | { state: 'done' }
  | { state: 'empty' }
  | { state: 'stopped'; reason: 'offline' | 'auth' | 'conflict' | 'blocked'; message: string }

type Reply = { ok: true; total?: number; review?: boolean } | { ok: false; code: string; message: string }

async function send(item: QueueItem): Promise<Reply | null> {
  const base = { user_id: item.user_id, company: item.company, visit_id: item.visit_id, outlet_nama: item.outlet_nama }
  let init: RequestInit
  if (item.op === 'photo') {
    const fd = new FormData()
    for (const [k, v] of Object.entries({ op: 'photo', ...base })) fd.set(k, v)
    fd.set('foto', new File([item.foto], 'toko.jpg', { type: 'image/jpeg' }))
    init = { method: 'POST', body: fd }
  } else {
    const body =
      item.op === 'checkin'
        ? { op: item.op, ...base, outlet_id: item.outlet_id, check_in: item.check_in, lat: item.lat, lng: item.lng }
        : item.op === 'checkout'
          ? { op: item.op, ...base, hasil: item.hasil, items: item.items, alasan: item.alasan, catatan: item.catatan, check_out: item.check_out }
          : { op: item.op, ...base }
    init = { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }
  }
  try {
    const r = await fetch('/api/sync', { ...init, credentials: 'same-origin', cache: 'no-store' })
    // Sesi habis → proxy mengalihkan ke /login (HTML). Apa pun selain JSON kita = belum tersinkron.
    if (!(r.headers.get('content-type') ?? '').includes('application/json')) {
      return r.redirected
        ? { ok: false, code: 'auth', message: 'Sesi habis. Login ulang untuk menyinkronkan.' }
        : { ok: false, code: 'offline', message: 'Server belum bisa dihubungi. Dicoba lagi nanti.' }
    }
    return (await r.json()) as Reply
  } catch {
    return null // tidak ada koneksi
  }
}

let running: Promise<SyncResult> | null = null

/** Kirim antrian berurutan, berhenti di kegagalan pertama (urutan check-in → foto → check-out penting). */
export function flush(): Promise<SyncResult> {
  running ??= (async (): Promise<SyncResult> => {
    try {
      const items = (await queueAll()).sort((a, b) => a.seq! - b.seq!)
      if (!items.length) return { state: 'empty' }
      for (const item of items) {
        if (item.error) return { state: 'stopped', reason: 'blocked', message: item.error.message }
        const res = await send(item)
        if (!res) return { state: 'stopped', reason: 'offline', message: 'Belum ada koneksi.' }
        if (res.ok) {
          if (res.review) {
            await addNotice(`${item.outlet_nama}: data offline bentrok dengan data di server, dikirim ke supervisor/admin untuk ditinjau.`)
          } else if (item.op === 'checkout' && typeof res.total === 'number' && Math.abs(res.total - item.estimasi) >= 1) {
            await addNotice(`${item.outlet_nama}: total order final ${rupiah(res.total)} (perkiraan di HP ${rupiah(item.estimasi)}), harga berubah sebelum tersinkron.`)
          }
          await queueDel(item.seq!)
          notifyChanged()
          continue
        }
        if (res.code === 'offline') return { state: 'stopped', reason: 'offline', message: res.message }
        // Sesi habis / akun lain sedang login: jangan dikunci, akan terkirim saat pemiliknya login lagi.
        if (res.code === 'auth' || res.code === 'mismatch') return { state: 'stopped', reason: 'auth', message: res.message }
        if (res.code === 'conflict') return { state: 'stopped', reason: 'conflict', message: res.message }
        // rejected / invalid: tidak akan berhasil kalau dikirim ulang → tunggu keputusan sales.
        await queuePut({ ...item, error: { code: res.code, message: res.message } })
        notifyChanged()
        return { state: 'stopped', reason: 'blocked', message: res.message }
      }
      return { state: 'done' }
    } finally {
      running = null
    }
  })()
  return running
}

export async function addNotice(text: string) {
  const list = (await kvGet<string[]>('notices')) ?? []
  await kvSet('notices', [...list, text].slice(-10))
}

/**
 * Buang langkah yang ditolak permanen, beserta langkah lanjutan kunjungan yang sama
 * (mis. check-in ditolak → foto & check-out kunjungan itu ikut dibuang).
 */
export async function discardBlocked(item: QueueItem) {
  const all = await queueAll()
  const drop = item.op === 'checkin' ? all.filter((x) => x.visit_id === item.visit_id) : [item]
  for (const x of drop) await queueDel(x.seq!)
  notifyChanged()
}

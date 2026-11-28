// Penyimpanan offline di HP (IndexedDB, tanpa library). Hanya dipakai di browser.
// kv: snapshot data rute + kunjungan lokal + catatan hasil sinkron. queue: langkah yang belum terkirim.

export type SnapOutlet = {
  id: string
  nama: string
  area: string
  tipe: string
  hari: number[]
  sales_id: string | null
  /** Titik outlet untuk urutan rute offline (snapshot lama tanpa titik: undefined). */
  lat?: number | null
  lng?: number | null
}
export type SnapProduct = { id: string; sku: string; nama: string; harga: number; promo_pct: number }
export type SnapActive = { id: string; outlet_id: string; outlet_nama: string; check_in: string; has_photo: boolean }
/** Kunjungan hari ini yang sudah selesai di server (supaya mode offline tidak menawarkan check-in ulang). */
export type SnapDone = { id: string; outlet_id: string; outlet_nama: string; check_in: string; hasil: 'order' | 'tidak' | null; total: number }
export type Snapshot = {
  user_id: string
  company: string
  company_nama: string
  nama: string
  saved_at: string
  outlets: SnapOutlet[]
  products: SnapProduct[]
  active: SnapActive | null
  /** Snapshot lama tidak punya field ini: undefined. */
  done?: SnapDone[]
}

/** Kunjungan yang dicatat atau diubah di HP saat offline (belum tentu sudah tersinkron). */
export type LocalVisit = {
  id: string
  outlet_id: string
  outlet_nama: string
  check_in: string
  has_photo: boolean
  status: 'aktif' | 'selesai' | 'batal'
  hasil?: 'order' | 'tidak'
  estimasi?: number
}

export type QueueOp =
  | { op: 'checkin'; outlet_id: string; check_in: string; lat: number | null; lng: number | null }
  | { op: 'photo'; foto: Blob }
  | { op: 'checkout'; hasil: 'order' | 'tidak'; items: { product_id: string; qty: number }[]; alasan: string | null; catatan: string | null; check_out: string; estimasi: number }
  | { op: 'cancel' }

export type QueueItem = QueueOp & {
  seq?: number
  user_id: string
  company: string
  visit_id: string
  outlet_nama: string
  created_at: string
  /** Ditolak permanen oleh server: antrian berhenti di sini sampai sales memutuskan. */
  error?: { code: string; message: string }
}

const DB = 'rutesales-offline'

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => {
      req.result.createObjectStore('kv')
      req.result.createObjectStore('queue', { keyPath: 'seq', autoIncrement: true })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

async function tx<T>(store: 'kv' | 'queue', mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open()
  return new Promise((resolve, reject) => {
    const t = db.transaction(store, mode)
    const req = fn(t.objectStore(store))
    t.oncomplete = () => {
      db.close()
      resolve(req.result)
    }
    t.onerror = () => reject(t.error)
  })
}

export const kvGet = <T>(key: string) => tx<T | undefined>('kv', 'readonly', (s) => s.get(key))
export const kvSet = (key: string, value: unknown) => tx('kv', 'readwrite', (s) => s.put(value, key))
export const kvDel = (key: string) => tx('kv', 'readwrite', (s) => s.delete(key))

export const queueAll = () => tx<QueueItem[]>('queue', 'readonly', (s) => s.getAll())
export const queueAdd = (item: QueueItem) => tx('queue', 'readwrite', (s) => s.add(item))
export const queuePut = (item: QueueItem) => tx('queue', 'readwrite', (s) => s.put(item))
export const queueDel = (seq: number) => tx('queue', 'readwrite', (s) => s.delete(seq))

export const getSnapshot = () => kvGet<Snapshot>('snapshot')
export const getLocalVisits = async () => (await kvGet<LocalVisit[]>('visits')) ?? []
export async function putLocalVisit(v: LocalVisit) {
  const list = (await getLocalVisits()).filter((x) => x.id !== v.id)
  await kvSet('visits', [...list, v])
}

/** Logout: hapus semua data user dari HP. Pemanggil wajib memastikan antrian sudah kosong. */
export async function wipe() {
  await Promise.all([kvDel('snapshot'), kvDel('visits'), kvDel('notices')])
}

/** Beri tahu komponen lain di halaman bahwa isi antrian / data offline berubah. */
export const OFFLINE_EVENT = 'rutesales:offline-changed'
export const notifyChanged = () => window.dispatchEvent(new Event(OFFLINE_EVENT))

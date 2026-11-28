// Service worker RuteSales.
// 3a: app bisa di-install + halaman "Sedang offline".
// 3b: halaman lapangan (/lapangan) beserta JS/CSS-nya disimpan, dipakai saat rute/kunjungan dibuka tanpa sinyal.
// HTML berisi data user TIDAK di-cache. /lapangan & /offline tidak berisi data user (datanya di IndexedDB).
const CACHE = 'rutesales-v2'
const SHELL = '/lapangan'
const PRECACHE = ['/offline', '/pwa-icon/192']
// Halaman yang saat offline diganti halaman lapangan.
const FIELD_PATHS = [/^\/$/, /^\/rute\/?$/, /^\/kunjungan\//, /^\/lapangan\/?$/]

/** Simpan halaman lapangan + semua aset /_next/static yang dirujuknya (supaya benar-benar jalan offline). */
async function cacheShell() {
  const res = await fetch(SHELL, { cache: 'no-store' })
  if (!res.ok) return
  const html = await res.clone().text()
  const assets = [...new Set(html.match(/\/_next\/static\/[^"'\s)]+/g) ?? [])]
  const c = await caches.open(CACHE)
  await c.put(SHELL, res)
  await Promise.all(assets.map((a) => c.match(a).then((hit) => hit || c.add(a).catch(() => {}))))
}

let lastShellRefresh = 0
/** Setelah deploy baru, halaman lapangan diperbarui saat app dibuka online (paling sering tiap 10 menit). */
function refreshShellSoon() {
  if (Date.now() - lastShellRefresh < 10 * 60 * 1000) return Promise.resolve()
  lastShellRefresh = Date.now()
  return cacheShell().catch(() => {})
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((c) => c.addAll(PRECACHE))
      .then(cacheShell)
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const req = event.request
  if (req.method !== 'GET') return
  const url = new URL(req.url)
  if (url.origin !== self.location.origin) return

  if (req.mode === 'navigate') {
    const field = FIELD_PATHS.some((re) => re.test(url.pathname))
    event.respondWith(
      fetch(req)
        .then((res) => {
          event.waitUntil(refreshShellSoon())
          return res
        })
        .catch(async () => (field && (await caches.match(SHELL))) || caches.match('/offline')),
    )
    return
  }
  if (url.pathname.startsWith('/_next/static/')) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((res) => {
            if (res.ok) {
              const copy = res.clone()
              caches.open(CACHE).then((c) => c.put(req, copy))
            }
            return res
          }),
      ),
    )
  }
})

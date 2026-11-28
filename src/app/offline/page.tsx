export const metadata = { title: 'Offline · RuteSales SFA' }
export const dynamic = 'force-static'

/** Ditampilkan service worker saat halaman diminta tanpa koneksi. Tanpa data user (aman di-cache). */
export default function OfflinePage() {
  return (
    <main className="grid min-h-dvh place-items-center p-6">
      <div className="panel grid max-w-sm gap-3 p-6 text-center">
        <p className="font-display text-[22px] font-extrabold">Sedang offline</p>
        <p className="text-[15px] leading-6 text-mute">
          Halaman ini butuh koneksi internet. Cek sinyal atau Wi-Fi, lalu coba lagi.
        </p>
        <a href="/rute" className="btn btn-primary">
          Coba lagi
        </a>
      </div>
    </main>
  )
}

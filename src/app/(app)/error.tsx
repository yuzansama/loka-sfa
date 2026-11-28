'use client'

/**
 * Error di halaman app. Paling sering: sinyal hilang saat check-in / order dikirim.
 * Arahkan ke mode lapangan (bisa dipakai offline) daripada layar error kosong.
 */
export default function AppError({ reset }: { error: Error; reset: () => void }) {
  return (
    <section className="page">
      <div className="panel grid max-w-md gap-3 p-5">
        <p className="font-display text-[20px] font-extrabold">Koneksi terputus atau terjadi kesalahan</p>
        <p className="text-[14px] leading-6 text-mute">
          Kalau sinyal sedang hilang, lanjutkan kunjungan di mode lapangan. Data disimpan di HP dan dikirim otomatis saat
          ada sinyal. Isian yang belum terkirim perlu diisi ulang.
        </p>
        <a href="/lapangan" className="btn btn-primary">
          Buka mode lapangan
        </a>
        <button type="button" className="btn btn-soft" onClick={reset}>
          Coba lagi
        </button>
      </div>
    </section>
  )
}

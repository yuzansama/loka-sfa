import { ImageResponse } from 'next/og'

/** Ikon app RuteSales (latar biru Loka, titik rute). Logo di zona aman 60% supaya aman untuk ikon maskable. */
export function appIcon(size: number) {
  const s = size * 0.6
  return new ImageResponse(
    (
      <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#1a33b0' }}>
        <svg width={s} height={s} viewBox="0 0 26 26">
          <circle cx="5" cy="21" r="3.6" fill="#ffffff" />
          <circle cx="10.5" cy="15.5" r="1.4" fill="#aecff5" />
          <circle cx="15" cy="11.5" r="1.4" fill="#aecff5" />
          <circle cx="21" cy="5.5" r="3.6" fill="#f5b800" />
        </svg>
      </div>
    ),
    { width: size, height: size },
  )
}

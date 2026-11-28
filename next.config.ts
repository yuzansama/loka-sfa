import type { NextConfig } from 'next'

// Header keamanan untuk semua halaman (pentest 28 Nov 2026, temuan F-01).
// CSP sengaja hanya mengatur pembingkaian, base, form, dan plugin: aturan script/style penuh butuh nonce
// untuk script inline Next.js. ponytail: tambah script-src/style-src ber-nonce kalau perlu CSP penuh.
const SECURITY_HEADERS = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Content-Security-Policy', value: "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'" },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // GPS & kamera dipakai app sendiri (check-in, foto toko); fitur lain dimatikan.
  { key: 'Permissions-Policy', value: 'geolocation=(self), camera=(self), microphone=(), payment=(), usb=()' },
]

const nextConfig: NextConfig = {
  experimental: {
    // Foto toko dikompres di HP (maks ~1 MB, batas bucket) + overhead multipart.
    serverActions: { bodySizeLimit: '2mb' },
  },
  async headers() {
    return [{ source: '/:path*', headers: SECURITY_HEADERS }]
  },
}

export default nextConfig

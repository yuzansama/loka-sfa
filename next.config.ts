import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  experimental: {
    // Foto toko dikompres di HP (maks ~1 MB, batas bucket) + overhead multipart.
    serverActions: { bodySizeLimit: '2mb' },
  },
}

export default nextConfig

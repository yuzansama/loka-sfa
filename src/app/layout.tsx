import type { Metadata, Viewport } from 'next'
import { Montserrat } from 'next/font/google'
import './globals.css'

// Font brand Loka Global Pacific (sama dengan lokaglobalpacific.com)
const montserrat = Montserrat({ subsets: ['latin'], variable: '--font-montserrat' })

export const metadata: Metadata = {
  title: 'RuteSales SFA · Loka Global Pacific',
  description: 'Rute kunjungan, order dan dashboard tim sales',
}

export const viewport: Viewport = { themeColor: '#1a33b0', width: 'device-width', initialScale: 1 }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" className={montserrat.variable}>
      <body>{children}</body>
    </html>
  )
}

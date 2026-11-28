import { FieldApp } from './FieldApp'

export const metadata = { title: 'Lapangan · RuteSales SFA' }
// Halaman statis tanpa data user di HTML-nya, jadi aman di-cache service worker untuk dipakai offline.
export const dynamic = 'force-static'

export default function LapanganPage() {
  return <FieldApp />
}

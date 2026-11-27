import Link from 'next/link'

export function Logo() {
  return (
    <Link href="/" className="flex min-h-11 items-center gap-[14px] font-display text-[19px] font-bold tracking-[-0.01em]">
      <svg width="26" height="26" viewBox="0 0 26 26" aria-hidden="true">
        <circle cx="5" cy="21" r="3.6" fill="#56B4E9" />
        <circle cx="10.5" cy="15.5" r="1.4" fill="#9ba7bf" />
        <circle cx="15" cy="11.5" r="1.4" fill="#9ba7bf" />
        <circle cx="21" cy="5.5" r="3.6" fill="#E69F00" />
      </svg>
      RuteSales
    </Link>
  )
}

export type VisitState = 'belum' | 'aktif' | 'order' | 'tidak'

const STATUS: Record<VisitState, { icon: string; text: string; cls: string }> = {
  belum: { icon: '○', text: 'Belum dikunjungi', cls: 'text-mute' },
  aktif: { icon: '◉', text: 'Sedang dikunjungi', cls: 'text-blue' },
  order: { icon: '✓', text: 'Order', cls: 'text-green' },
  tidak: { icon: '✕', text: 'Tanpa order', cls: 'text-verm' },
}

/** Status kunjungan: selalu ikon + teks, tidak hanya warna. */
export function StatusChip({ state, extra }: { state: VisitState; extra?: string }) {
  const s = STATUS[state]
  return (
    <span className={`chip ${s.cls}`}>
      <span aria-hidden="true">{s.icon}</span>
      {s.text}
      {extra && <span className="font-normal">· {extra}</span>}
    </span>
  )
}

/** Pesan hasil aksi dari query string (?pesan=… / ?ok=…). */
export function Notice({ pesan, ok }: { pesan?: string | string[]; ok?: string | string[] }) {
  const text = typeof pesan === 'string' ? pesan : typeof ok === 'string' ? ok : null
  if (!text) return null
  const error = typeof pesan === 'string'
  return (
    <p
      role={error ? 'alert' : 'status'}
      className={`panel mb-4 flex items-start gap-2 px-4 py-3 text-[14px] ${error ? 'text-verm' : 'text-green'}`}
    >
      <span aria-hidden="true">{error ? '✕' : '✓'}</span>
      {text}
    </p>
  )
}

export const visitState = (v: { check_out: string | null; hasil: string | null } | undefined): VisitState =>
  !v ? 'belum' : !v.check_out ? 'aktif' : v.hasil === 'order' ? 'order' : 'tidak'

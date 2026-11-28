import Link from 'next/link'

export function Logo() {
  return (
    <Link href="/" className="flex min-h-11 items-center gap-3 text-(--bar-fg,#ffffff)">
      <svg width="28" height="28" viewBox="0 0 26 26" aria-hidden="true">
        <circle cx="5" cy="21" r="3.6" fill="var(--bar-dot, #ffffff)" />
        <circle cx="10.5" cy="15.5" r="1.4" fill="#aecff5" />
        <circle cx="15" cy="11.5" r="1.4" fill="#aecff5" />
        <circle cx="21" cy="5.5" r="3.6" fill="#f5b800" />
      </svg>
      <span className="grid leading-[1.15]">
        <span className="font-display text-[19px] font-extrabold tracking-[0.01em]">
          Rute<span className="text-(--bar-accent,#f5b800)">Sales</span>
        </span>
        {/* ponytail: disembunyikan di HP < 400px supaya logo + tanggal muat satu baris */}
        <span className="whitespace-nowrap text-[11px] font-semibold tracking-[0.04em] text-(--bar-sub,#c9d6fa) max-[399px]:hidden">
          by Loka Global Pacific
        </span>
      </span>
    </Link>
  )
}

// Ikon garis sederhana milik sendiri (24×24, stroke currentColor).
const ICONS = {
  route: 'M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM18 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM8 17h3m3 0h1a3 3 0 0 0 0-6H9a3 3 0 0 1 0-6h4',
  store: 'M4 10v9h16v-9M3 6l2-3h14l2 3v1a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0V6ZM10 19v-5h4v5',
  logout: 'M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l-4-4 4-4M6 12h10',
  check: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM8 12.5l2.5 2.5L16 9.5',
  target: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM12 12h.01',
  wallet: 'M4 7a2 2 0 0 1 2-2h11v4M4 7v10a2 2 0 0 0 2 2h14V9H6a2 2 0 0 1-2-2ZM16 14h.01',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2',
  pin: 'M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11ZM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z',
  inbox: 'M3 13h5l1.5 3h5L16 13h5M5 5h14l2 8v6H3v-6l2-8Z',
  alert: 'M12 3.5 21.5 20h-19L12 3.5ZM12 10v4.5M12 17.5h.01',
} as const
export type IconName = keyof typeof ICONS

export function Icon({ name, size = 20, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      <path d={ICONS[name]} />
    </svg>
  )
}

/** Empty state ramah dengan ikon. */
export function EmptyState({ icon, title, text }: { icon: IconName; title: string; text?: string }) {
  return (
    <div className="grid justify-items-center gap-2 px-4 py-8 text-center">
      <span className="grid size-14 place-items-center rounded-pill border border-line bg-panel2 text-mute">
        <Icon name={icon} size={26} />
      </span>
      <p className="font-display text-[17px] font-semibold">{title}</p>
      {text && <p className="max-w-[320px] text-[14px] text-mute">{text}</p>}
    </div>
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
export function StatusChip({ state, extra, onDark }: { state: VisitState; extra?: string; onDark?: boolean }) {
  const s = STATUS[state]
  return (
    <span className={`chip ${onDark ? 'text-white' : s.cls}`}>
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

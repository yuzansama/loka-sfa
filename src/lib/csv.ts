// CSV untuk Excel (pengaturan Indonesia): pemisah ";", desimal koma, UTF-8 BOM, baris CRLF.

type Cell = string | number | boolean | null | undefined

/** Satu sel. Teks yang diawali = + - @ (atau tab/CR) diberi ' supaya Excel tidak menjalankannya sebagai rumus. */
export function cell(v: Cell): string {
  if (v === null || v === undefined) return ''
  if (typeof v === 'boolean') return v ? 'Ya' : 'Tidak'
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : v.toFixed(2).replace('.', ',')
  let s = String(v)
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[";\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

export function toCsv(header: string[], rows: Cell[][]): string {
  return '﻿' + [header, ...rows].map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n'
}

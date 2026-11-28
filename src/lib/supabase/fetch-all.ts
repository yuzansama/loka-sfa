/**
 * Ambil semua baris, per halaman 1000 (batas default API Supabase), untuk laporan rentang panjang.
 * `page(from, to)` harus membuat query baru setiap kali (builder Supabase tidak bisa dipakai ulang).
 * ponytail: berurutan; cukup untuk laporan beberapa ribu kunjungan. Kalau puluhan ribu, pindah ke view/RPC agregat.
 */
export async function fetchAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  size = 1000,
): Promise<T[]> {
  const all: T[] = []
  for (let from = 0; ; from += size) {
    const { data, error } = await page(from, from + size - 1)
    if (error) throw new Error(error.message)
    all.push(...(data ?? []))
    if (!data || data.length < size) return all
  }
}

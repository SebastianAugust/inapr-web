/**
 * Perapian teks untuk lapisan API publik (murni, tanpa I/O; diuji di tests/api.unit.test.ts).
 *
 * Masuk (POST): `line()` = buang karakter kontrol/zero-width, spasi putih ganda -> satu, pangkas (lihat normalize.cleanText).
 * Keluar (GET): `out*()` memaksa setiap field memenuhi tipe & batas KONTRAK-DATA sebelum dikirim,
 * sehingga data lama/rusak di DB tidak bisa menghasilkan respons di luar kontrak (mis. URL `javascript:`).
 * Teks TIDAK di-escape HTML: respons berupa JSON dan landing merender sebagai teks (React).
 */
import { charLength, cleanMultiline, cleanText, isHttpUrl, isValidDate } from './normalize.ts'

/** Satu baris, dirapikan. Non-string -> ''. */
export function line(value: unknown): string {
  return typeof value === 'string' ? cleanText(value) : ''
}

/** Potong ke `max` karakter (code point, sama dengan cara MySQL/landing menghitung). */
export function truncate(value: string, max: number): string {
  return charLength(value) <= max ? value : Array.from(value).slice(0, max).join('')
}

/** Teks satu baris untuk respons: string dirapikan & dipotong; kosong/non-string -> null. */
export function outText(value: unknown, max: number): string | null {
  const s = truncate(line(value), max)
  return s === '' ? null : s
}

/** Teks banyak baris (deskripsi, isi berita): baris baru dipertahankan. Kosong/non-string -> null. */
export function outMultiline(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null
  const s = truncate(cleanMultiline(value), max)
  return s === '' ? null : s
}

/** Hanya URL http(s) absolut <= max; selain itu null. */
export function outHttpUrl(value: unknown, max = 2000): string | null {
  if (typeof value !== 'string') return null
  const s = value.trim()
  return isHttpUrl(s, max) ? s : null
}

/** `YYYY-MM-DD` yang ada di kalender (timestamp ISO / Date dipotong ke tanggalnya); selain itu null. */
export function outDate(value: unknown): string | null {
  let s: string
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return null
    s = value.toISOString().slice(0, 10)
  } else if (typeof value === 'string') {
    s = value.trim().slice(0, 10)
  } else {
    return null
  }
  return isValidDate(s) ? s : null
}

/** Bilangan bulat dalam rentang (number atau string digit dari driver); selain itu null. */
export function outInt(value: unknown, min: number, max: number): number | null {
  const n = typeof value === 'string' && /^-?\d{1,10}$/.test(value) ? Number(value) : value
  return typeof n === 'number' && Number.isInteger(n) && n >= min && n <= max ? n : null
}

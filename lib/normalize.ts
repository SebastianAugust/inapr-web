/**
 * Normalisasi & validasi input (murni, tanpa I/O; diuji di tests/unit.test.ts).
 * Dipakai lib/* sebagai lapisan pertahanan kedua; lapisan API (R4) tetap memvalidasi lebih dulu.
 */

// Karakter kontrol C0/C1 (kecuali spasi putih yang ditangani terpisah), zero-width, dan kontrol arah teks.
const INVISIBLE = /[\u0000-\u0008\u000E-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u2064\uFEFF]/g

/** Satu baris: buang karakter kontrol, semua spasi putih (termasuk baris baru) -> satu spasi, pangkas. */
export function cleanText(value: string): string {
  return value.normalize('NFC').replace(INVISIBLE, '').replace(/\s+/g, ' ').trim()
}

/** Teks banyak baris (deskripsi, isi berita): pertahankan baris baru, rapikan spasi di dalam baris. */
export function cleanMultiline(value: string): string {
  return value
    .normalize('NFC')
    .replace(/\r\n?/g, '\n')
    .replace(INVISIBLE, '')
    .replace(/[\t\v\f\u00A0\u1680\u2000-\u200A\u2028\u2029\u202F\u205F\u3000]/g, ' ')
    .split('\n')
    .map((line) => line.replace(/ {2,}/g, ' ').trimEnd())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** Email: dipangkas dan huruf kecil (disimpan dalam bentuk ini). */
export function normalizeEmail(value: string): string {
  return cleanText(value).toLowerCase()
}

const EMAIL_RE =
  /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/

export function isValidEmail(value: string): boolean {
  if (value.length > 254) return false
  const at = value.lastIndexOf('@')
  if (at < 1 || at > 64) return false
  return EMAIL_RE.test(value)
}

/** Hanya URL http(s) absolut, tanpa spasi/karakter kontrol, maks. `max` karakter. */
export function isHttpUrl(value: string, max = 2000): boolean {
  if (value.length === 0 || value.length > max) return false
  if (/[\s\u0000-\u001F\u007F]/.test(value)) return false
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return false
  }
  return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname.length > 0
}

/**
 * Escape untuk pola LIKE dengan karakter escape bawaan MySQL/MariaDB (backslash).
 * Nilai hasil tetap dikirim sebagai parameter `?`, misalnya `nama LIKE ?` dengan `%${escapeLike(q)}%`.
 */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`)
}

export const SLUG_RE = /^[a-z0-9-]{1,120}$/
export const PUBLIC_ID_RE = /^[A-Za-z0-9_-]{1,100}$/

/** Slug dari judul: huruf kecil, tanpa diakritik, non-alfanumerik -> tanda hubung, maks. `max`. */
export function slugify(value: string, max = 120): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036F]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, max)
    .replace(/-+$/g, '')
}

/** `YYYY-MM-DD` yang benar-benar ada di kalender. */
export function isValidDate(value: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!m) return false
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const dt = new Date(Date.UTC(y, mo - 1, d))
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d
}

/** Panjang dalam karakter (code point), sama seperti cara MySQL menghitung VARCHAR utf8mb4. */
export function charLength(value: string): number {
  return Array.from(value).length
}

// ---------- validator field (melempar InvalidInput) ----------

export class InvalidInput extends Error {
  field: string
  constructor(field: string) {
    super(`invalid: ${field}`)
    this.name = 'InvalidInput'
    this.field = field
  }
}

function isBlank(v: unknown): boolean {
  return v === undefined || v === null || (typeof v === 'string' && cleanText(v) === '')
}

export function reqText(v: unknown, field: string, max: number, min = 1): string {
  if (typeof v !== 'string') throw new InvalidInput(field)
  const s = cleanText(v)
  const n = charLength(s)
  if (n < min || n > max) throw new InvalidInput(field)
  return s
}

export function optText(v: unknown, field: string, max: number, min = 1): string | null {
  if (isBlank(v)) return null
  return reqText(v, field, max, min)
}

export function optMultiline(v: unknown, field: string, max: number): string | null {
  if (v === undefined || v === null) return null
  if (typeof v !== 'string') throw new InvalidInput(field)
  const s = cleanMultiline(v)
  if (s === '') return null
  if (charLength(s) > max) throw new InvalidInput(field)
  return s
}

export function reqEmail(v: unknown, field = 'email'): string {
  if (typeof v !== 'string') throw new InvalidInput(field)
  const s = normalizeEmail(v)
  if (!isValidEmail(s)) throw new InvalidInput(field)
  return s
}

export function optEmail(v: unknown, field = 'email'): string | null {
  return isBlank(v) ? null : reqEmail(v, field)
}

export function optHttpUrl(v: unknown, field: string, max = 2000): string | null {
  if (isBlank(v)) return null
  if (typeof v !== 'string') throw new InvalidInput(field)
  const s = v.trim()
  if (!isHttpUrl(s, max)) throw new InvalidInput(field)
  return s
}

export function reqDate(v: unknown, field: string): string {
  if (typeof v !== 'string' || !isValidDate(v.trim())) throw new InvalidInput(field)
  return v.trim()
}

export function optDate(v: unknown, field: string): string | null {
  return isBlank(v) ? null : reqDate(v, field)
}

export function reqInt(v: unknown, field: string, min: number, max: number): number {
  const n = typeof v === 'string' && /^-?\d+$/.test(v.trim()) ? Number(v.trim()) : v
  if (typeof n !== 'number' || !Number.isInteger(n) || n < min || n > max) throw new InvalidInput(field)
  return n
}

export function optInt(v: unknown, field: string, min: number, max: number): number | null {
  return isBlank(v) ? null : reqInt(v, field, min, max)
}

/** Boolean ketat: true/false/1/0 saja. */
export function reqBool(v: unknown, field: string): boolean {
  if (v === true || v === 1) return true
  if (v === false || v === 0) return false
  throw new InvalidInput(field)
}

/** Id baris internal (AUTO_INCREMENT): bilangan bulat positif, boleh dari string digit. */
export function parseRowId(v: unknown): number | null {
  if (typeof v === 'number') return Number.isSafeInteger(v) && v > 0 ? v : null
  if (typeof v === 'string' && /^[1-9]\d{0,9}$/.test(v)) {
    const n = Number(v)
    return n <= 4294967295 ? n : null
  }
  return null
}

export function oneOf<T extends string>(v: unknown, field: string, allowed: readonly T[]): T {
  if (typeof v === 'string' && (allowed as readonly string[]).includes(v)) return v as T
  throw new InvalidInput(field)
}

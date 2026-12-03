/**
 * Validasi input panel admin (murni; diuji di tests/admin.unit.test.ts).
 * Server action memvalidasi ulang di sini (jangan percaya atribut HTML), lalu lib/* memvalidasi lagi (lapisan kedua).
 * Pesan galat bahasa Indonesia, tanpa menggemakan nilai input.
 */
import { z } from 'zod'
import { ADMIN_ROLES, type AdminRole } from '../auth/constants.ts'
import { charLength, cleanMultiline, cleanText, isValidDate, isValidEmail, normalizeEmail, parseRowId } from '../normalize.ts'

export const PAGE_SIZE = 25
export const MAX_QUERY_LENGTH = 100
export const REJECT_REASON_MAX = 500
export const YEAR_MIN = 1990
export const YEAR_MAX = 2100

// ---------- parameter URL (searchParams) ----------

export type RawParams = Record<string, string | string[] | undefined>

function first(v: string | string[] | undefined): string | undefined {
  return Array.isArray(v) ? v[0] : v
}

/** Halaman ≥ 1 (bilangan bulat ≤ 100000); selain itu 1. */
export function parsePage(v: string | string[] | undefined): number {
  const s = first(v)
  if (!s || !/^\d{1,6}$/.test(s)) return 1
  const n = Number(s)
  return n >= 1 && n <= 100_000 ? n : 1
}

/** Kata kunci: dirapikan, maks. 100 karakter. */
export function parseQuery(v: string | string[] | undefined): string {
  const s = first(v)
  if (typeof s !== 'string') return ''
  return Array.from(cleanText(s)).slice(0, MAX_QUERY_LENGTH).join('')
}

export function parseEnum<T extends string>(v: string | string[] | undefined, allowed: readonly T[]): T | undefined {
  const s = first(v)
  return typeof s === 'string' && (allowed as readonly string[]).includes(s) ? (s as T) : undefined
}

/** Tanggal `YYYY-MM-DD` yang valid; selain itu undefined (tanpa filter). */
export function parseDateParam(v: string | string[] | undefined): string | undefined {
  const s = first(v)
  return typeof s === 'string' && isValidDate(s) ? s : undefined
}

/** Id baris dari parameter URL; selain itu undefined. */
export function parseIdParam(v: string | string[] | undefined): number | undefined {
  const s = first(v)
  return typeof s === 'string' ? (parseRowId(s) ?? undefined) : undefined
}

/** 'ya' / 'tidak' -> boolean; selain itu undefined (tanpa filter). */
export function parseYesNo(v: string | string[] | undefined): boolean | undefined {
  const s = first(v)
  if (s === 'ya') return true
  if (s === 'tidak') return false
  return undefined
}

/** Membangun query string untuk tautan (nilai kosong dibuang). */
export function buildQuery(params: Record<string, string | number | undefined | null>): string {
  const sp = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    if (v === undefined || v === null || v === '') continue
    if (k === 'page' && Number(v) === 1) continue
    sp.set(k, String(v))
  }
  const s = sp.toString()
  return s ? `?${s}` : ''
}

// ---------- FormData ----------

/** Ambil field string tertentu saja (File & field lain dibuang). Checkbox tak dicentang -> absen. */
export function formFields(fd: FormData, names: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const name of names) {
    const v = fd.get(name)
    if (typeof v === 'string') out[name] = v
  }
  return out
}

// ---------- potongan skema ----------

export function reqText(label: string, min: number, max: number) {
  const msg = `${label} harus ${min}–${max} karakter`
  return z
    .string({ error: msg })
    .max(4 * max + 100, { error: msg })
    .transform((s) => cleanText(s))
    .refine((s) => charLength(s) >= min && charLength(s) <= max, { error: msg })
}

export function optText(label: string, min: number, max: number) {
  const msg = `${label} harus ${min}–${max} karakter atau dikosongkan`
  return z
    .string({ error: msg })
    .max(4 * max + 100, { error: msg })
    .optional()
    .transform((s) => cleanText(s ?? ''))
    .refine((s) => s === '' || (charLength(s) >= min && charLength(s) <= max), { error: msg })
    .transform((s) => (s === '' ? null : s))
}

const optEmail = z
  .string({ error: 'email tidak valid' })
  .max(400, { error: 'email tidak valid' })
  .optional()
  .transform((s) => normalizeEmail(s ?? ''))
  .refine((s) => s === '' || isValidEmail(s), { error: 'email tidak valid' })
  .transform((s) => (s === '' ? null : s))

const reqEmail = z
  .string({ error: 'email tidak valid' })
  .max(400, { error: 'email tidak valid' })
  .transform((s) => normalizeEmail(s))
  .refine((s) => isValidEmail(s), { error: 'email tidak valid' })

const optYear = z
  .string({ error: 'tahun tidak valid' })
  .optional()
  .transform((s) => (s ?? '').trim())
  .refine((s) => s === '' || (/^\d{4}$/.test(s) && Number(s) >= YEAR_MIN && Number(s) <= YEAR_MAX), {
    error: `tahun harus ${YEAR_MIN}–${YEAR_MAX} atau dikosongkan`,
  })
  .transform((s) => (s === '' ? null : Number(s)))

/** Checkbox HTML: dicentang = 'on' / '1' / 'true'; absen = false. */
export const checkbox = z
  .string()
  .optional()
  .transform((s) => s === 'on' || s === '1' || s === 'true')

export const rowId = z
  .string({ error: 'id tidak valid' })
  .transform((s) => parseRowId(s.trim()))
  .refine((n): n is number => n !== null, { error: 'id tidak valid' })
  .transform((n) => n as number)

// ---------- pendaftaran ----------

export const approveSchema = z.object({ id: rowId })

export const rejectSchema = z.object({
  id: rowId,
  alasan: z
    .string({ error: 'alasan penolakan wajib diisi' })
    .max(4 * REJECT_REASON_MAX + 100, { error: `alasan penolakan maks. ${REJECT_REASON_MAX} karakter` })
    .transform((s) => cleanMultiline(s))
    .refine((s) => charLength(s) >= 1, { error: 'alasan penolakan wajib diisi' })
    .refine((s) => charLength(s) <= REJECT_REASON_MAX, { error: `alasan penolakan maks. ${REJECT_REASON_MAX} karakter` }),
})

// ---------- anggota ----------

export const MEMBER_FIELDS = ['nama', 'email', 'institusi', 'tahun_daftar', 'tampil_di_publik'] as const

export const memberCreateSchema = z.object({
  nama: reqText('nama', 2, 200),
  email: optEmail,
  institusi: optText('institusi', 2, 200),
  tahun_daftar: optYear,
  tampil_di_publik: checkbox,
})

/** Status yang boleh dipilih di formulir ubah anggota (Pending/Rejected hanya lewat verifikasi pendaftaran). */
export const EDITABLE_MEMBER_STATUSES = ['Active', 'Inactive'] as const

export const memberUpdateSchema = memberCreateSchema.extend({
  id: rowId,
  status: z.enum(EDITABLE_MEMBER_STATUSES, { error: 'status tidak valid' }).optional(),
})

export const memberIdSchema = z.object({ id: rowId })

// ---------- akun admin ----------

const role = z.enum(ADMIN_ROLES as [AdminRole, ...AdminRole[]], { error: 'peran tidak valid' })

export const adminCreateSchema = z.object({
  email: reqEmail.refine((s) => s.length <= 254, { error: 'email tidak valid' }),
  nama: reqText('nama', 2, 200),
  peran: role,
})

export const adminIdSchema = z.object({ id: rowId })
export const adminRoleSchema = z.object({ id: rowId, peran: role })

export const changePasswordSchema = z
  .object({
    lama: z.string({ error: 'kata sandi lama wajib diisi' }).min(1, { error: 'kata sandi lama wajib diisi' }).max(1024, {
      error: 'kata sandi lama tidak valid',
    }),
    baru: z.string({ error: 'kata sandi baru wajib diisi' }).min(1, { error: 'kata sandi baru wajib diisi' }).max(1024, {
      error: 'kata sandi baru terlalu panjang',
    }),
    konfirmasi: z.string({ error: 'konfirmasi wajib diisi' }),
  })
  .refine((v) => v.baru === v.konfirmasi, { error: 'konfirmasi tidak sama dengan kata sandi baru', path: ['konfirmasi'] })
  .refine((v) => v.baru !== v.lama, { error: 'kata sandi baru harus berbeda dari yang lama', path: ['baru'] })

// ---------- galat ----------

/** Pesan pertama per field (tanpa nilai input). */
export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {}
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? '_')
    if (!(key in out)) out[key] = issue.message
  }
  return out
}

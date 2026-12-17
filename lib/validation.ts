/**
 * Skema zod untuk badan POST /api/public/* (murni; diuji di tests/api.unit.test.ts).
 * Sumber aturan: landing/docs/KONTRAK-DATA.md. lib/registrations.ts & lib/webinar_registrations.ts
 * memvalidasi ulang (lapisan kedua) sebelum menyimpan.
 *
 * - Teks: buang karakter kontrol, spasi ganda -> satu, pangkas (cleanText), lalu cek panjang (code point).
 * - Email: dirapikan + huruf kecil, format & <= 254.
 * - Field tak dikenal dibuang (z.object default = strip), jadi tidak pernah diteruskan ke DB.
 * - Tipe ketat: angka harus number (bukan string), persetujuan_privasi harus literal `true`.
 */
import { z } from 'zod'
import { charLength, cleanText, isHttpUrl, isValidEmail, normalizeEmail, PUBLIC_ID_RE, SLUG_RE } from './normalize.ts'
import { currentYearWIB } from './rules.ts'

export { PUBLIC_ID_RE, SLUG_RE }

const MSG = {
  nama: 'nama harus 2-200 karakter',
  email: 'email tidak valid',
  institusi: 'institusi harus 2-200 karakter',
  tahun_daftar: 'tahun_daftar harus tahun berjalan atau berikutnya',
  bukti_bayar: 'bukti_bayar harus tautan http(s) maks. 2000 karakter',
  bukti_bayar_id: 'bukti_bayar_id tidak valid',
  persetujuan_privasi: 'persetujuan kebijakan privasi wajib',
} as const

type Field = keyof typeof MSG

/** Teks satu baris wajib, min..max karakter setelah dirapikan. */
function text(field: Field, min: number, max: number) {
  return z
    .string({ error: MSG[field] })
    .max(4 * max + 100, { error: MSG[field] }) // batas kasar sebelum perapian (badan sudah <= 10 KB)
    .transform((s) => cleanText(s))
    .refine((s) => {
      const n = charLength(s)
      return n >= min && n <= max
    }, { error: MSG[field] })
}

/** Teks opsional: absen / null / kosong setelah dirapikan -> undefined; selain itu min..max. */
function optionalText(field: Field, min: number, max: number) {
  return z
    .union([z.string({ error: MSG[field] }), z.null()], { error: MSG[field] })
    .optional()
    .transform((v) => (typeof v === 'string' ? cleanText(v) : ''))
    .refine((s) => s === '' || (charLength(s) >= min && charLength(s) <= max), { error: MSG[field] })
    .transform((s) => (s === '' ? undefined : s))
}

const email = z
  .string({ error: MSG.email })
  .max(400, { error: MSG.email })
  .transform((s) => normalizeEmail(s))
  .refine((s) => isValidEmail(s), { error: MSG.email })

const privacy = z.literal(true, { error: MSG.persetujuan_privasi })

const buktiBayar = z
  .union([z.string({ error: MSG.bukti_bayar }), z.null()], { error: MSG.bukti_bayar })
  .optional()
  .transform((v) => (typeof v === 'string' ? v.trim() : ''))
  .refine((s) => s === '' || isHttpUrl(s, 2000), { error: MSG.bukti_bayar })
  .transform((s) => (s === '' ? null : s))

/** Id unggahan bukti bayar (R16): 32 hex huruf kecil; absen / null / kosong -> null. */
const buktiBayarId = z
  .union([z.string({ error: MSG.bukti_bayar_id }), z.null()], { error: MSG.bukti_bayar_id })
  .optional()
  .transform((v) => (typeof v === 'string' ? v.trim() : ''))
  .refine((s) => s === '' || /^[0-9a-f]{32}$/.test(s), { error: MSG.bukti_bayar_id })
  .transform((s) => (s === '' ? null : s))

/** Pendaftaran anggota. `now` dapat disuntik untuk tes (tahun berjalan menurut WIB). */
export function registrationSchema(now: Date = new Date()) {
  const year = currentYearWIB(now)
  return z.object({
    nama: text('nama', 2, 200),
    email,
    institusi: text('institusi', 2, 200),
    tahun_daftar: z.int({ error: MSG.tahun_daftar }).min(year, { error: MSG.tahun_daftar }).max(year + 1, { error: MSG.tahun_daftar }),
    bukti_bayar: buktiBayar,
    bukti_bayar_id: buktiBayarId,
    persetujuan_privasi: privacy,
  })
}

export const participantSchema = z.object({
  nama: text('nama', 2, 200),
  email,
  institusi: optionalText('institusi', 2, 200),
  persetujuan_privasi: privacy,
})

export type RegistrationBody = z.output<ReturnType<typeof registrationSchema>>
export type ParticipantBody = z.output<typeof participantSchema>

export type Validated<T> = { ok: true; data: T } | { ok: false; error: string }

/** Pesan galat singkat untuk pengguna: field pertama yang gagal (urut sesuai formulir). Tanpa gema nilai input. */
function firstMessage(err: z.ZodError): string {
  const order: Field[] = ['nama', 'email', 'institusi', 'tahun_daftar', 'bukti_bayar', 'bukti_bayar_id', 'persetujuan_privasi']
  const fields = new Set(err.issues.map((i) => String(i.path[0] ?? '')))
  for (const f of order) if (fields.has(f)) return MSG[f]
  return 'data tidak valid'
}

export function validateRegistration(body: unknown, now: Date = new Date()): Validated<RegistrationBody> {
  const r = registrationSchema(now).safeParse(body)
  return r.success ? { ok: true, data: r.data } : { ok: false, error: firstMessage(r.error) }
}

export function validateParticipant(body: unknown): Validated<ParticipantBody> {
  const r = participantSchema.safeParse(body)
  return r.success ? { ok: true, data: r.data } : { ok: false, error: firstMessage(r.error) }
}

/**
 * Honeypot sisi server: field opsional `alamat_web` (nama sama dengan honeypot landing).
 * Terisi = nilai apa pun selain absen/null/false/string kosong (setelah dipangkas).
 */
export function isHoneypotFilled(body: Record<string, unknown>): boolean {
  const v = body.alamat_web
  if (v === undefined || v === null || v === false) return false
  if (typeof v === 'string') return v.trim() !== ''
  return true
}

/** Validasi parameter dinamis SEBELUM query. */
export function isPublicId(v: unknown): v is string {
  return typeof v === 'string' && PUBLIC_ID_RE.test(v)
}

export function isSlug(v: unknown): v is string {
  return typeof v === 'string' && SLUG_RE.test(v)
}

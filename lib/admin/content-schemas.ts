/**
 * Validasi input modul konten panel admin (R8; murni, diuji di tests/admin-content.unit.test.ts).
 * Server action memvalidasi di sini (jangan percaya atribut HTML), lalu lib/* memvalidasi lagi (lapis kedua).
 * Pesan galat bahasa Indonesia tanpa menggemakan nilai input.
 */
import { z } from 'zod'
import { ACTIVITY_TYPES, ATTENDANCE_STATUSES, LIMITS, NEWS_STATUSES, PUBLICATION_TYPES } from '../content-constants.ts'
import { charLength, cleanMultiline, isHttpUrl, isValidDate, SLUG_RE } from '../normalize.ts'
import { INVOICE_STATUSES, parseAmount, validatePattern } from '../rules.ts'
import { checkbox, optText, reqText, rowId } from './schemas.ts'

// ---------- potongan ----------

/** URL opsional: kosong -> null; selain itu WAJIB http(s) absolut (javascript:, data:, //host ditolak). */
export function optUrl(label: string) {
  const msg = `${label} harus URL lengkap yang diawali http:// atau https://`
  return z
    .string({ error: msg })
    .max(LIMITS.url + 100, { error: `${label} maks. ${LIMITS.url} karakter` })
    .optional()
    .transform((s) => (s ?? '').trim())
    .refine((s) => s === '' || isHttpUrl(s, LIMITS.url), { error: msg })
    .transform((s) => (s === '' ? null : s))
}

/** Teks banyak baris opsional (baris baru dipertahankan; tetap teks biasa, bukan HTML). */
export function optMultiline(label: string, max: number) {
  const msg = `${label} maks. ${max} karakter`
  return z
    .string({ error: msg })
    .max(4 * max + 1000, { error: msg })
    .optional()
    .transform((s) => cleanMultiline(s ?? ''))
    .refine((s) => charLength(s) <= max, { error: msg })
    .transform((s) => (s === '' ? null : s))
}

export function reqDate(label: string) {
  const msg = `${label} wajib diisi (tanggal valid)`
  return z
    .string({ error: msg })
    .max(20, { error: msg })
    .transform((s) => s.trim())
    .refine((s) => isValidDate(s), { error: msg })
}

export function optDate(label: string) {
  const msg = `${label} tidak valid`
  return z
    .string({ error: msg })
    .max(20, { error: msg })
    .optional()
    .transform((s) => (s ?? '').trim())
    .refine((s) => s === '' || isValidDate(s), { error: msg })
    .transform((s) => (s === '' ? null : s))
}

const idOnly = z.object({ id: rowId })
export const idSchema = idOnly

// ---------- kegiatan ----------

export const ACTIVITY_FIELDS = [
  'jenis',
  'tanggal',
  'tanggal_selesai',
  'waktu',
  'tema',
  'penyaji',
  'institusi',
  'lokasi',
  'deskripsi',
  'youtube_url',
  'materi_url',
  'pendaftaran_dibuka',
  'terbit',
] as const

const L = LIMITS.activity

const activityBase = z.object({
  jenis: z.enum(ACTIVITY_TYPES, { error: 'jenis tidak valid' }),
  tanggal: optDate('tanggal'),
  tanggal_selesai: optDate('tanggal selesai'),
  waktu: optText('waktu', 1, L.waktu),
  tema: reqText('tema', 3, L.tema),
  penyaji: optText('penyaji', 2, L.penyaji),
  institusi: optText('institusi', 2, L.institusi),
  lokasi: optText('lokasi', 2, L.lokasi),
  deskripsi: optMultiline('deskripsi', L.deskripsi),
  youtube_url: optUrl('URL YouTube'),
  materi_url: optUrl('URL materi'),
  pendaftaran_dibuka: checkbox,
  terbit: checkbox,
})

/** tanggal_selesai ≥ tanggal; tanggal_selesai tanpa tanggal mulai ditolak. */
function activityDates(v: { tanggal: string | null; tanggal_selesai: string | null }, ctx: z.RefinementCtx) {
  if (v.tanggal_selesai && !v.tanggal) {
    ctx.addIssue({ code: 'custom', path: ['tanggal'], message: 'isi tanggal mulai bila tanggal selesai diisi' })
  } else if (v.tanggal && v.tanggal_selesai && v.tanggal_selesai < v.tanggal) {
    ctx.addIssue({ code: 'custom', path: ['tanggal_selesai'], message: 'tanggal selesai tidak boleh sebelum tanggal mulai' })
  }
}

export const activityCreateSchema = activityBase.superRefine(activityDates)
export const activityUpdateSchema = activityBase.extend({ id: rowId }).superRefine(activityDates)
export type ActivityForm = z.infer<typeof activityCreateSchema>

// ---------- peserta ----------

export const attendanceSchema = z.object({
  id: rowId,
  status_kehadiran: z.enum(ATTENDANCE_STATUSES, { error: 'status kehadiran tidak valid' }),
})

// ---------- arsip webinar ----------

export const ARCHIVE_FIELDS = ['tanggal', 'waktu', 'penyaji', 'institusi', 'tema', 'youtube_url', 'materi_url'] as const

const A = LIMITS.archive

export const archiveCreateSchema = z.object({
  tanggal: reqDate('tanggal'),
  waktu: optText('waktu', 1, A.waktu),
  penyaji: optText('penyaji', 2, A.penyaji),
  institusi: optText('institusi', 2, A.institusi),
  tema: reqText('tema', 3, A.tema),
  youtube_url: optUrl('URL YouTube'),
  materi_url: optUrl('URL materi'),
})
export const archiveUpdateSchema = archiveCreateSchema.extend({ id: rowId })

// ---------- berita ----------

export const NEWS_FIELDS = ['judul', 'slug', 'ringkasan', 'isi', 'tanggal', 'penulis', 'gambar_url', 'status'] as const

const N = LIMITS.news

/** Slug opsional: kosong -> null (dibuat otomatis dari judul); selain itu harus `[a-z0-9-]{1,120}`. */
const optSlug = z
  .string({ error: 'slug tidak valid' })
  .max(200, { error: 'slug maks. 120 karakter' })
  .optional()
  .transform((s) => (s ?? '').trim())
  .refine((s) => s === '' || SLUG_RE.test(s), { error: 'slug hanya huruf kecil a–z, angka, dan tanda hubung (1–120 karakter)' })
  .transform((s) => (s === '' ? null : s))

export const newsCreateSchema = z.object({
  judul: reqText('judul', 3, N.judul),
  slug: optSlug,
  ringkasan: optText('ringkasan', 1, N.ringkasan),
  isi: optMultiline('isi', N.isi),
  tanggal: reqDate('tanggal'),
  penulis: optText('penulis', 2, N.penulis),
  gambar_url: optUrl('URL gambar'),
  status: z.enum(NEWS_STATUSES, { error: 'status tidak valid' }),
})
export const newsUpdateSchema = newsCreateSchema.extend({ id: rowId })

// ---------- publikasi ----------

export const PUBLICATION_FIELDS = ['judul', 'penulis', 'tahun', 'jenis', 'sumber', 'url', 'terbit'] as const

const P = LIMITS.publication

const optPubYear = z
  .string({ error: 'tahun tidak valid' })
  .optional()
  .transform((s) => (s ?? '').trim())
  .refine((s) => s === '' || (/^\d{4}$/.test(s) && Number(s) >= P.tahunMin && Number(s) <= P.tahunMax), {
    error: `tahun harus ${P.tahunMin}–${P.tahunMax} atau dikosongkan`,
  })
  .transform((s) => (s === '' ? null : Number(s)))

export const publicationCreateSchema = z.object({
  judul: reqText('judul', 3, P.judul),
  penulis: optText('penulis', 2, P.penulis),
  tahun: optPubYear,
  jenis: z.enum(PUBLICATION_TYPES, { error: 'jenis tidak valid' }),
  sumber: optText('sumber', 2, P.sumber),
  url: optUrl('URL'),
  terbit: checkbox,
})
export const publicationUpdateSchema = publicationCreateSchema.extend({ id: rowId })

// ---------- invoice ----------

export const INVOICE_TARGETS = ['anggota', 'peserta'] as const

export const invoiceCreateSchema = z.object({
  target: z.enum(INVOICE_TARGETS, { error: 'pilih anggota atau peserta' }),
  target_id: z
    .string({ error: 'id anggota/peserta tidak valid' })
    .transform((s) => s.trim())
    .pipe(rowId),
  jumlah: z
    .string({ error: 'jumlah wajib diisi' })
    .max(30, { error: 'jumlah tidak valid' })
    .transform((s) => parseAmount(s.trim()))
    .refine((s): s is string => s !== null, {
      error: 'jumlah harus lebih dari 0, angka tanpa pemisah ribuan (mis. 150000 atau 150000.50)',
    })
    .transform((s) => s as string),
})

export const invoiceStatusSchema = z.object({
  id: rowId,
  status: z.enum(INVOICE_STATUSES, { error: 'status tidak valid' }),
})

// ---------- pengaturan nomor ----------

export const NUMBER_JENIS_RE = /^[a-z_]{1,30}$/
export const COUNTER_MAX = 4_294_967_295

export const numberSettingSchema = z.object({
  jenis: z
    .string({ error: 'jenis tidak valid' })
    .refine((s) => NUMBER_JENIS_RE.test(s), { error: 'jenis tidak valid' }),
  pola: z
    .string({ error: 'pola wajib diisi' })
    .transform((s) => s.trim())
    .refine((s) => validatePattern(s), {
      error: 'pola 1–100 karakter: tepat satu [NOMOR], [TAHUN] opsional (maks. satu), selain token hanya A–Z, a–z, 0–9, . _ / -',
    }),
  penghitung_terakhir: z
    .string({ error: 'penghitung wajib diisi' })
    .transform((s) => s.trim())
    .refine((s) => /^\d{1,10}$/.test(s) && Number(s) <= COUNTER_MAX, { error: 'penghitung harus bilangan bulat ≥ 0' })
    .transform((s) => Number(s)),
})

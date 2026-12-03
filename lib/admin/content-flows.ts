/**
 * Alur server action modul konten R8 (kegiatan, peserta, arsip webinar, berita, publikasi, invoice, pengaturan nomor)
 * dengan dependensi yang disuntik (murni; diuji tanpa DB/Next di tests/admin-content.unit.test.ts).
 *
 * Urutan tiap alur: validasi zod -> lib/* (validasi lapis kedua + transaksi + audit_log) -> invalidasi
 * (tag `public:*` bila data publik berubah; server action juga me-refresh halaman) -> ActionState.
 * Galat lib dipetakan ke pesan tanpa detail teknis; isian dikembalikan agar tidak hilang.
 */
import type { z } from 'zod'
import type { Actor } from '../audit.ts'
import type { AttendanceStatus } from '../content-constants.ts'
import { PUBLIC_TAGS } from '../public-tags.ts'
import type { Result } from '../result.ts'
import type { InvoiceStatus } from '../rules.ts'
import { errorState, failMessage, okState, type ActionState } from './action-core.ts'
import {
  activityCreateSchema,
  activityUpdateSchema,
  ARCHIVE_FIELDS,
  ACTIVITY_FIELDS,
  archiveCreateSchema,
  archiveUpdateSchema,
  attendanceSchema,
  idSchema,
  invoiceCreateSchema,
  invoiceStatusSchema,
  NEWS_FIELDS,
  newsCreateSchema,
  newsUpdateSchema,
  numberSettingSchema,
  PUBLICATION_FIELDS,
  publicationCreateSchema,
  publicationUpdateSchema,
} from './content-schemas.ts'
import { fieldErrors } from './schemas.ts'

export type Invalidate = (tags: string[]) => void
type Fail = { ok: false; code: string; field?: string }
type Done<T extends object = Record<never, never>> = Result<T, string>

function echo(raw: Record<string, string>, fields: readonly string[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const k of fields) if (typeof raw[k] === 'string') out[k] = raw[k]
  return out
}

// ---------- CRUD generik ----------

export type EntitySpec<C> = {
  fields: readonly string[]
  createSchema: z.ZodType<C>
  updateSchema: z.ZodType<C & { id: number }>
  /** Tag cache publik yang diinvalidasi setelah mutasi berhasil ([] = data privat). */
  tags: string[]
  messages: { created: string; updated: string; deleted: string }
  /** Pesan khusus untuk kode gagal lib (null = pakai failMessage umum). */
  failure?: (f: Fail) => { message: string; field?: string } | null
}

export type EntityDeps<C> = {
  create(input: C, actor: Actor): Promise<Done<{ id: number }>>
  update(id: number, input: C, actor: Actor): Promise<Done>
  remove(id: number, actor: Actor): Promise<Done>
  invalidate: Invalidate
}

function failState<C>(spec: EntitySpec<C>, f: Fail, values?: Record<string, string>): ActionState {
  const custom = spec.failure?.(f) ?? null
  const message = custom?.message ?? failMessage(f.code, f.field)
  const field = custom?.field ?? f.field
  return errorState(message, { fieldErrors: field && spec.fields.includes(field) ? { [field]: message } : undefined, values })
}

export async function saveEntityFlow<C>(
  spec: EntitySpec<C>,
  deps: EntityDeps<C>,
  actor: Actor,
  raw: Record<string, string>,
  mode: 'create' | 'update',
): Promise<ActionState> {
  const values = echo(raw, spec.fields)
  if (mode === 'create') {
    const parsed = spec.createSchema.safeParse(raw)
    if (!parsed.success) return errorState('Periksa kembali isian formulir.', { fieldErrors: fieldErrors(parsed.error), values })
    const r = await deps.create(parsed.data, actor)
    if (!r.ok) return failState(spec, r, values)
    deps.invalidate(spec.tags)
    return okState(spec.messages.created, { id: String(r.id) })
  }
  const parsed = spec.updateSchema.safeParse(raw)
  if (!parsed.success) {
    const fe = fieldErrors(parsed.error)
    if (fe.id) return errorState(failMessage('not_found'))
    return errorState('Periksa kembali isian formulir.', { fieldErrors: fe, values })
  }
  const { id, ...rest } = parsed.data
  const r = await deps.update(id, rest as unknown as C, actor)
  if (!r.ok) return failState(spec, r, values)
  deps.invalidate(spec.tags)
  return okState(spec.messages.updated, { id: String(id) })
}

export async function deleteEntityFlow<C>(
  spec: EntitySpec<C>,
  deps: Pick<EntityDeps<C>, 'remove' | 'invalidate'>,
  actor: Actor,
  raw: Record<string, string>,
): Promise<ActionState> {
  const parsed = idSchema.safeParse(raw)
  if (!parsed.success) return errorState(failMessage('not_found'))
  const r = await deps.remove(parsed.data.id, actor)
  if (!r.ok) return failState(spec, r)
  deps.invalidate(spec.tags)
  return okState(spec.messages.deleted)
}

// ---------- spesifikasi per entitas ----------

export type ActivityValues = z.infer<typeof activityCreateSchema>
export const ACTIVITY_SPEC: EntitySpec<ActivityValues> = {
  fields: ACTIVITY_FIELDS,
  createSchema: activityCreateSchema,
  updateSchema: activityUpdateSchema,
  tags: [PUBLIC_TAGS.activities],
  messages: { created: 'Kegiatan dibuat.', updated: 'Perubahan kegiatan disimpan.', deleted: 'Kegiatan dihapus.' },
  failure: (f) => {
    if (f.code === 'conflict' && (f.field === 'peserta' || f.field === 'invoice' || !f.field)) {
      return {
        message:
          'Kegiatan tidak dapat dihapus karena sudah memiliki peserta atau invoice terkait. ' +
          'Sembunyikan saja: hapus centang "Terbit" lalu simpan.',
      }
    }
    if (f.code === 'invalid' && f.field === 'tanggal_selesai') return { message: 'tanggal selesai tidak boleh sebelum tanggal mulai' }
    return null
  },
}

export type ArchiveValues = z.infer<typeof archiveCreateSchema>
export const ARCHIVE_SPEC: EntitySpec<ArchiveValues> = {
  fields: ARCHIVE_FIELDS,
  createSchema: archiveCreateSchema,
  updateSchema: archiveUpdateSchema,
  tags: [PUBLIC_TAGS.archives],
  messages: { created: 'Arsip webinar ditambahkan.', updated: 'Perubahan arsip disimpan.', deleted: 'Arsip webinar dihapus.' },
}

export type NewsValues = z.infer<typeof newsCreateSchema>
export const NEWS_SPEC: EntitySpec<NewsValues> = {
  fields: NEWS_FIELDS,
  createSchema: newsCreateSchema,
  updateSchema: newsUpdateSchema,
  tags: [PUBLIC_TAGS.news],
  messages: { created: 'Berita dibuat.', updated: 'Perubahan berita disimpan.', deleted: 'Berita dihapus.' },
  failure: (f) => (f.code === 'duplicate' ? { message: 'Slug sudah dipakai berita lain. Pilih slug lain.', field: 'slug' } : null),
}

export type PublicationValues = z.infer<typeof publicationCreateSchema>
export const PUBLICATION_SPEC: EntitySpec<PublicationValues> = {
  fields: PUBLICATION_FIELDS,
  createSchema: publicationCreateSchema,
  updateSchema: publicationUpdateSchema,
  tags: [PUBLIC_TAGS.publications],
  messages: { created: 'Publikasi ditambahkan.', updated: 'Perubahan publikasi disimpan.', deleted: 'Publikasi dihapus.' },
}

// ---------- peserta ----------

export type ParticipantDeps = {
  setAttendance(id: number, status: AttendanceStatus, actor: Actor): Promise<Done>
  remove(id: number, actor: Actor): Promise<Done>
  invalidate: Invalidate
}

export async function attendanceFlow(deps: ParticipantDeps, actor: Actor, raw: Record<string, string>): Promise<ActionState> {
  const parsed = attendanceSchema.safeParse(raw)
  if (!parsed.success) {
    const fe = fieldErrors(parsed.error)
    return errorState(fe.id ? failMessage('not_found') : (fe.status_kehadiran ?? 'Data tidak valid.'))
  }
  const r = await deps.setAttendance(parsed.data.id, parsed.data.status_kehadiran, actor)
  if (!r.ok) return errorState(failMessage(r.code, r.field))
  deps.invalidate([])
  return okState(`Status kehadiran: ${parsed.data.status_kehadiran}.`)
}

export async function deleteParticipantFlow(
  deps: Pick<ParticipantDeps, 'remove' | 'invalidate'>,
  actor: Actor,
  raw: Record<string, string>,
): Promise<ActionState> {
  const parsed = idSchema.safeParse(raw)
  if (!parsed.success) return errorState(failMessage('not_found'))
  const r = await deps.remove(parsed.data.id, actor)
  if (!r.ok) {
    if (r.code === 'conflict') return errorState('Peserta tidak dapat dihapus karena sudah memiliki invoice.')
    return errorState(failMessage(r.code, r.field))
  }
  deps.invalidate([])
  return okState('Peserta dihapus.')
}

// ---------- invoice ----------

export type InvoiceDeps = {
  create(
    input: { anggota_id?: number; peserta_id?: number; jumlah: string },
    actor: Actor,
  ): Promise<Done<{ id: number; nomor_invoice: string }>>
  setStatus(id: number, status: InvoiceStatus, actor: Actor): Promise<Done<{ from: InvoiceStatus; to: InvoiceStatus }>>
  invalidate: Invalidate
}

const INVOICE_FORM_FIELDS = ['target', 'target_id', 'jumlah'] as const

export async function createInvoiceFlow(
  deps: Pick<InvoiceDeps, 'create' | 'invalidate'>,
  actor: Actor,
  raw: Record<string, string>,
): Promise<ActionState> {
  const values = echo(raw, INVOICE_FORM_FIELDS)
  const parsed = invoiceCreateSchema.safeParse(raw)
  if (!parsed.success) return errorState('Periksa kembali isian formulir.', { fieldErrors: fieldErrors(parsed.error), values })
  const { target, target_id, jumlah } = parsed.data
  const r = await deps.create(target === 'anggota' ? { anggota_id: target_id, jumlah } : { peserta_id: target_id, jumlah }, actor)
  if (!r.ok) {
    if (r.code === 'not_found') {
      const msg = target === 'anggota' ? 'Anggota dengan id tersebut tidak ditemukan.' : 'Peserta dengan id tersebut tidak ditemukan.'
      return errorState(msg, { fieldErrors: { target_id: msg }, values })
    }
    return errorState(failMessage(r.code, r.field), { values })
  }
  deps.invalidate([])
  return okState(`Invoice ${r.nomor_invoice} dibuat (Pending).`, { id: String(r.id), nomor_invoice: r.nomor_invoice })
}

export const INVOICE_TRANSITION_DENIED =
  'Perubahan status ini tidak diizinkan dari status sekarang. Invoice Paid hanya dapat dikoreksi oleh superadmin.'

export async function invoiceStatusFlow(
  deps: Pick<InvoiceDeps, 'setStatus' | 'invalidate'>,
  actor: Actor,
  raw: Record<string, string>,
): Promise<ActionState> {
  const parsed = invoiceStatusSchema.safeParse(raw)
  if (!parsed.success) {
    const fe = fieldErrors(parsed.error)
    return errorState(fe.id ? failMessage('not_found') : (fe.status ?? 'Data tidak valid.'))
  }
  const r = await deps.setStatus(parsed.data.id, parsed.data.status, actor)
  if (!r.ok) return errorState(r.code === 'conflict' ? INVOICE_TRANSITION_DENIED : failMessage(r.code, r.field))
  deps.invalidate([])
  return okState(`Status invoice diubah: ${r.from} → ${r.to}.`)
}

// ---------- pengaturan nomor ----------

export type NumberSettingDeps = {
  get(jenis: string): Promise<{ pola: string; penghitung_terakhir: number } | null>
  update(jenis: string, patch: { pola?: string; penghitung_terakhir?: number }, actor: Actor): Promise<Done>
  invalidate: Invalidate
}

const NUMBER_FORM_FIELDS = ['pola', 'penghitung_terakhir'] as const

/** Ubah pola/penghitung. Penghitung hanya boleh naik (dicek di sini dan lagi di lib dalam transaksi FOR UPDATE). */
export async function numberSettingFlow(deps: NumberSettingDeps, actor: Actor, raw: Record<string, string>): Promise<ActionState> {
  const values = echo(raw, NUMBER_FORM_FIELDS)
  const parsed = numberSettingSchema.safeParse(raw)
  if (!parsed.success) {
    const fe = fieldErrors(parsed.error)
    if (fe.jenis) return errorState(failMessage('not_found'))
    return errorState('Periksa kembali isian formulir.', { fieldErrors: fe, values })
  }
  const { jenis, pola, penghitung_terakhir } = parsed.data
  const cur = await deps.get(jenis)
  if (!cur) return errorState(failMessage('not_found'))
  if (penghitung_terakhir < cur.penghitung_terakhir) {
    const msg = `penghitung tidak boleh turun (sekarang ${cur.penghitung_terakhir})`
    return errorState(msg, { fieldErrors: { penghitung_terakhir: msg }, values })
  }
  if (pola === cur.pola && penghitung_terakhir === cur.penghitung_terakhir) return okState('Tidak ada perubahan.')
  const r = await deps.update(jenis, { pola, penghitung_terakhir }, actor)
  if (!r.ok) {
    if (r.code === 'invalid' && r.field === 'penghitung_terakhir') {
      const msg = 'penghitung tidak boleh turun (nilai berubah sejak halaman dibuka; muat ulang)'
      return errorState(msg, { fieldErrors: { penghitung_terakhir: msg }, values })
    }
    return errorState(failMessage(r.code, r.field), { values })
  }
  deps.invalidate([])
  return okState('Pengaturan nomor disimpan.')
}

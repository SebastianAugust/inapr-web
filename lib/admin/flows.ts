/**
 * Alur server action pendaftaran & anggota dengan dependensi yang disuntik (murni; diuji tanpa DB/Next).
 * Server action di app/admin/(panel)/** menyuntik lib/* (MySQL), lib/mailer.ts, dan updateTag.
 *
 * Urutan tiap alur: validasi zod -> panggil lib (validasi lapis kedua + transaksi + audit_log) -> invalidasi tag
 * publik bila data publik berubah -> email (antrean R15; galat ditangkap) -> ActionState. Galat lib dipetakan ke pesan tanpa detail teknis.
 */
import type { Actor } from '../audit.ts'
import type { Mailer, MailRecipient } from '../mailer.ts'
import type { MemberPatch, MemberStatus, NewMemberInput } from '../members.ts'
import { PUBLIC_TAGS } from '../public-tags.ts'
import type { Result } from '../result.ts'
import { errorState, failMessage, okState, type ActionState } from './action-core.ts'
import { approveSchema, fieldErrors, memberCreateSchema, memberIdSchema, memberUpdateSchema, rejectSchema } from './schemas.ts'

type Invalidate = (tags: string[]) => void

function logMailError(err: unknown): void {
  console.error('[mailer] gagal (diabaikan):', err instanceof Error ? err.name : typeof err)
}

// ---------- pendaftaran ----------

export type VerifyFn = (
  id: number,
  action: 'Approved' | 'Rejected',
  actor: Actor & { adminId: number },
  alasan?: string | null,
) => Promise<Result<{ status: 'Approved' | 'Rejected'; member_id: string | null; penerima: MailRecipient }, string>>

export type RegistrationDeps = { verify: VerifyFn; mailer: Mailer; invalidate: Invalidate }

export async function approveRegistrationFlow(
  deps: RegistrationDeps,
  actor: Actor & { adminId: number },
  raw: Record<string, string>,
): Promise<ActionState> {
  const parsed = approveSchema.safeParse(raw)
  if (!parsed.success) return errorState(failMessage('not_found'))
  const r = await deps.verify(parsed.data.id, 'Approved', actor)
  if (!r.ok) return errorState(failMessage(r.code, r.field))
  deps.invalidate([PUBLIC_TAGS.members])
  const memberId = r.member_id ?? ''
  try {
    await deps.mailer.sendMemberApproved(r.penerima, { member_id: memberId })
  } catch (err) {
    logMailError(err)
  }
  return okState(`Pendaftaran disetujui. Member ID terbit: ${memberId}`, { member_id: memberId })
}

export async function rejectRegistrationFlow(
  deps: RegistrationDeps,
  actor: Actor & { adminId: number },
  raw: Record<string, string>,
): Promise<ActionState> {
  const parsed = rejectSchema.safeParse(raw)
  if (!parsed.success) {
    return errorState('Periksa kembali isian formulir.', { fieldErrors: fieldErrors(parsed.error), values: { alasan: raw.alasan ?? '' } })
  }
  const r = await deps.verify(parsed.data.id, 'Rejected', actor, parsed.data.alasan)
  if (!r.ok) return errorState(failMessage(r.code, r.field), { values: { alasan: raw.alasan ?? '' } })
  // Anggota Pending tidak tampil publik, jadi daftar publik tidak berubah; tetap diinvalidasi (murah, aman).
  deps.invalidate([PUBLIC_TAGS.members])
  try {
    await deps.mailer.sendMemberRejected(r.penerima, { alasan: parsed.data.alasan })
  } catch (err) {
    logMailError(err)
  }
  return okState('Pendaftaran ditolak.')
}

// ---------- anggota ----------

export type MemberDeps = {
  create(input: NewMemberInput, actor: Actor): Promise<Result<{ id: number; member_id: string }, string>>
  get(id: number): Promise<Result<{ item: { status: MemberStatus; member_id: string | null } }, string>>
  update(id: number, patch: MemberPatch, actor: Actor): Promise<Result<Record<never, never>, string>>
  setStatus(id: number, status: MemberStatus, actor: Actor): Promise<Result<Record<never, never>, string>>
  invalidate: Invalidate
}

const MEMBER_FORM_FIELDS = ['nama', 'email', 'institusi', 'tahun_daftar', 'tampil_di_publik', 'status'] as const

function echo(raw: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const k of MEMBER_FORM_FIELDS) if (typeof raw[k] === 'string') out[k] = raw[k]
  return out
}

/** Tambah anggota manual (Active, Member ID terbit atomik di registerNewMember). */
export async function createMemberFlow(
  deps: Pick<MemberDeps, 'create' | 'invalidate'>,
  actor: Actor,
  raw: Record<string, string>,
): Promise<ActionState> {
  const parsed = memberCreateSchema.safeParse(raw)
  if (!parsed.success) {
    return errorState('Periksa kembali isian formulir.', { fieldErrors: fieldErrors(parsed.error), values: echo(raw) })
  }
  const r = await deps.create(parsed.data, actor)
  if (!r.ok) {
    const fe = r.code === 'duplicate' ? { email: failMessage('duplicate', 'email') } : r.field ? { [r.field]: failMessage(r.code, r.field) } : undefined
    return errorState(failMessage(r.code, r.field), { fieldErrors: fe, values: echo(raw) })
  }
  deps.invalidate([PUBLIC_TAGS.members])
  return okState(`Anggota ditambahkan. Member ID: ${r.member_id}`, { id: String(r.id), member_id: r.member_id })
}

/**
 * Ubah anggota: field data + (opsional) status Active/Inactive.
 * Status hanya bisa diubah bila status sekarang Active/Inactive; menjadi Active wajib sudah punya Member ID
 * (Member ID hanya terbit lewat verifikasi pendaftaran atau tambah manual).
 */
export async function updateMemberFlow(deps: MemberDeps, actor: Actor, raw: Record<string, string>): Promise<ActionState> {
  const parsed = memberUpdateSchema.safeParse(raw)
  if (!parsed.success) {
    return errorState('Periksa kembali isian formulir.', { fieldErrors: fieldErrors(parsed.error), values: echo(raw) })
  }
  const { id, status, ...fields } = parsed.data
  const cur = await deps.get(id)
  if (!cur.ok) return errorState(failMessage(cur.code))
  const current = cur.item
  let nextStatus: MemberStatus | undefined
  if (status && status !== current.status) {
    if (current.status !== 'Active' && current.status !== 'Inactive') {
      return errorState('Status anggota Pending/Rejected hanya berubah lewat verifikasi pendaftaran.', { values: echo(raw) })
    }
    if (status === 'Active' && !current.member_id) {
      return errorState('Anggota belum punya Member ID; aktifkan lewat verifikasi pendaftaran.', { values: echo(raw) })
    }
    nextStatus = status
  }
  const up = await deps.update(id, fields, actor)
  if (!up.ok) {
    const fe = up.code === 'duplicate' ? { email: failMessage('duplicate', 'email') } : up.field ? { [up.field]: failMessage(up.code, up.field) } : undefined
    return errorState(failMessage(up.code, up.field), { fieldErrors: fe, values: echo(raw) })
  }
  if (nextStatus) {
    const st = await deps.setStatus(id, nextStatus, actor)
    if (!st.ok) return errorState(failMessage(st.code, st.field), { values: echo(raw) })
  }
  deps.invalidate([PUBLIC_TAGS.members])
  return okState('Perubahan disimpan.')
}

export async function deactivateMemberFlow(
  deps: Pick<MemberDeps, 'setStatus' | 'invalidate'>,
  actor: Actor,
  raw: Record<string, string>,
): Promise<ActionState> {
  const parsed = memberIdSchema.safeParse(raw)
  if (!parsed.success) return errorState(failMessage('not_found'))
  const r = await deps.setStatus(parsed.data.id, 'Inactive', actor)
  if (!r.ok) return errorState(failMessage(r.code, r.field))
  deps.invalidate([PUBLIC_TAGS.members])
  return okState('Anggota dinonaktifkan dan tidak lagi tampil di daftar publik.')
}

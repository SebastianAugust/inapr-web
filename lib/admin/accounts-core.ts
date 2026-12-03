/**
 * Aturan akun admin yang murni (diuji di tests/admin.unit.test.ts tanpa DB).
 * Penyimpanan ada di lib/admins.ts; server action di app/admin/(panel)/akun/actions.ts dan kata-sandi/actions.ts.
 */
import { randomBytes } from 'node:crypto'
import type { AdminRole } from '../auth/constants.ts'
import { checkPasswordStrength } from '../auth/password.ts'
import { errorState, failMessage, okState, type ActionState } from './action-core.ts'
import { changePasswordSchema, fieldErrors } from './schemas.ts'

/**
 * Password sementara sekali-tampil (reset/buat akun oleh superadmin): 20 karakter base64url dari 15 byte acak
 * (±120 bit). Tidak pernah disimpan polos, tidak dicatat di log/audit; hanya ditampilkan sekali di layar superadmin.
 */
export function generateTemporaryPassword(): string {
  for (let i = 0; i < 10; i++) {
    const candidate = randomBytes(15).toString('base64url')
    if (checkPasswordStrength(candidate).ok) return candidate
  }
  // Praktis tidak terjangkau; tetap kembalikan kandidat panjang.
  return randomBytes(24).toString('base64url')
}

export type AdminOp = 'deactivate' | 'activate' | 'role' | 'reset' | 'revoke'

/** Superadmin tidak boleh menonaktifkan/menurunkan/mereset/mencabut sesi dirinya sendiri lewat panel (cegah terkunci). */
export function isSelfOperationBlocked(actorAdminId: number, targetAdminId: number, op: AdminOp): boolean {
  return actorAdminId === targetAdminId && op !== 'activate'
}

/**
 * true bila perubahan membuat tidak ada superadmin aktif lagi.
 * `activeSuperadminIds` = id semua superadmin aktif SAAT INI (dibaca dengan FOR UPDATE di transaksi yang sama).
 */
export function removesLastSuperadmin(
  target: { id: number; peran: AdminRole; aktif: boolean },
  change: { peran?: AdminRole; aktif?: boolean },
  activeSuperadminIds: readonly number[],
): boolean {
  const wasActiveSuper = target.peran === 'superadmin' && target.aktif
  if (!wasActiveSuper) return false
  const stillActiveSuper = (change.peran ?? target.peran) === 'superadmin' && (change.aktif ?? target.aktif)
  if (stillActiveSuper) return false
  return activeSuperadminIds.filter((id) => id !== target.id).length === 0
}

export type OwnPasswordDeps = {
  /** Hash tersimpan + data konteks kekuatan (email/nama), atau null bila akun tidak ada/nonaktif. */
  load(adminId: number): Promise<{ hash: string; email: string; nama: string } | null>
  verify(password: string, hash: string): Promise<boolean>
  hash(password: string): Promise<string>
  /** Simpan hash baru, cabut semua sesi LAIN (pertahankan `keepSessionId`), tulis audit. */
  save(adminId: number, keepSessionId: number, hash: string): Promise<void>
  /** Batas percobaan per admin; false = ditolak. */
  allow(adminId: number): boolean
}

/** Admin mengganti kata sandinya sendiri: verifikasi kata sandi lama, cek kekuatan, cabut sesi lain. */
export async function changeOwnPasswordFlow(
  deps: OwnPasswordDeps,
  session: { adminId: number; sessionId: number },
  raw: Record<string, string>,
): Promise<ActionState> {
  const parsed = changePasswordSchema.safeParse(raw)
  if (!parsed.success) return errorState('Periksa kembali isian formulir.', { fieldErrors: fieldErrors(parsed.error) })
  if (!deps.allow(session.adminId)) return errorState(failMessage('rate_limited'))
  const current = await deps.load(session.adminId)
  if (!current) return errorState(failMessage('not_found'))
  if (!(await deps.verify(parsed.data.lama, current.hash))) {
    return errorState(failMessage('wrong_password'), { fieldErrors: { lama: failMessage('wrong_password') } })
  }
  const strength = checkPasswordStrength(parsed.data.baru, { email: current.email, nama: current.nama })
  if (!strength.ok) return errorState(strength.reason, { fieldErrors: { baru: strength.reason } })
  await deps.save(session.adminId, session.sessionId, await deps.hash(parsed.data.baru))
  return okState('Kata sandi diganti. Sesi di perangkat lain telah dicabut.')
}

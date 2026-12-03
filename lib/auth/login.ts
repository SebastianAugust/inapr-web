/**
 * Logika login admin (tanpa Next, tanpa HTTP): dipakai POST /api/admin/login dan tes unit.
 *
 * Aturan:
 * - Password SELALU diverifikasi dengan scrypt (hash dummy bila email tidak ada), juga saat akun terkunci/nonaktif,
 *   agar durasi respons tidak membedakan kasus.
 * - Semua kegagalan mengembalikan `{ ok:false }` dengan alasan INTERNAL (hanya untuk audit_log); lapisan HTTP
 *   menjawab satu pesan yang sama (LOGIN_FAILED_MESSAGE).
 * - 5 kegagalan password berturut-turut -> akun dikunci 15 menit (percobaan saat terkunci tidak memperpanjang kunci).
 * - Sesi selalu dibuat BARU setelah sukses; sesi lama dari cookie yang sama dicabut (anti session fixation).
 */
import { LOCK_DURATION_MS, LOCK_THRESHOLD, type AdminRole } from './constants.ts'
import { getDummyHash, hashPassword, needsRehash, verifyPassword } from './password.ts'
import { cleanupExpiredSessions, createSession, revokeSession } from './session.ts'
import type { AuthStore } from './store.ts'

export type LoginFailReason = 'unknown_email' | 'wrong_password' | 'locked' | 'inactive'

export type LoginResult =
  | { ok: true; token: string; expires: Date; admin: { id: number; nama: string; peran: AdminRole } }
  | { ok: false; reason: LoginFailReason }

export type LoginContext = {
  ip?: string | null
  userAgent?: string | null
  now?: Date
  /** Token sesi lama dari cookie permintaan (dicabut setelah login sukses). */
  previousToken?: string | null
}

export function normalizeLoginEmail(email: string): string {
  return email.trim().toLowerCase()
}

export async function attemptLogin(
  store: AuthStore,
  input: { email: string; password: string },
  ctx: LoginContext = {},
): Promise<LoginResult> {
  const now = ctx.now ?? new Date()
  const ip = ctx.ip ?? null
  const email = normalizeLoginEmail(input.email)
  const row = await store.findAdminByEmail(email)

  if (!row) {
    await verifyPassword(input.password, await getDummyHash())
    await store.audit({ adminId: null, aksi: 'login_gagal', entitas: 'admin', detail: 'akun tidak dikenal', ip })
    return { ok: false, reason: 'unknown_email' }
  }

  const passwordOk = await verifyPassword(input.password, row.kataSandiHash)

  if (!row.aktif) {
    await store.audit({ adminId: row.id, aksi: 'login_gagal', entitas: 'admin', entitasId: row.id, detail: 'akun nonaktif', ip })
    return { ok: false, reason: 'inactive' }
  }
  if (row.terkunciSampai && row.terkunciSampai.getTime() > now.getTime()) {
    await store.audit({ adminId: row.id, aksi: 'login_gagal', entitas: 'admin', entitasId: row.id, detail: 'akun terkunci', ip })
    return { ok: false, reason: 'locked' }
  }
  if (!passwordOk) {
    const locked = await store.registerFailure(row.id, LOCK_THRESHOLD, new Date(now.getTime() + LOCK_DURATION_MS))
    await store.audit({
      adminId: row.id,
      aksi: locked ? 'akun_dikunci' : 'login_gagal',
      entitas: 'admin',
      entitasId: row.id,
      detail: locked ? `${LOCK_THRESHOLD} kali gagal, dikunci ${LOCK_DURATION_MS / 60000} menit` : 'kata sandi salah',
      ip,
    })
    return { ok: false, reason: 'wrong_password' }
  }

  const newHash = needsRehash(row.kataSandiHash) ? await hashPassword(input.password) : undefined
  await store.registerSuccess(row.id, now, newHash)
  if (ctx.previousToken) await revokeSession(store, ctx.previousToken)
  const session = await createSession(store, row.id, { ip, userAgent: ctx.userAgent, now })
  await store.audit({
    adminId: row.id,
    aksi: 'login_sukses',
    entitas: 'admin',
    entitasId: row.id,
    detail: newHash ? 'hash diperbarui' : null,
    ip,
  })
  // Pembersihan best effort: kegagalan tidak membatalkan login.
  await cleanupExpiredSessions(store, now).catch(() => 0)
  return { ok: true, token: session.token, expires: session.expires, admin: { id: row.id, nama: row.nama, peran: row.peran } }
}

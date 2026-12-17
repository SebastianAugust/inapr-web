import 'server-only'
import { createHash, randomBytes } from 'node:crypto'
import { writeAudit } from '../audit.ts'
import { db, tx } from '../db.ts'
import { Abort } from '../guard.ts'
import { allowedOrigins } from '../http.ts'
import { composePasswordReset } from '../mail-templates.ts'
import { activeSmtpConfig, logMail, sendMail } from '../mailer.ts'
import { checkPasswordStrength, hashPassword, verifyPassword } from './password.ts'

/**
 * Lupa kata sandi admin (R15).
 *
 * - Token = 32 byte acak (base64url, 43 karakter), hanya SHA-256-nya disimpan (admin_password_resets).
 *   Kedaluwarsa 30 menit, sekali pakai; permintaan baru membatalkan token lama yang belum dipakai.
 * - Permintaan selalu dijawab SAMA (ada/tidak ada akun, aktif/nonaktif); email dikirim SETELAH respons (`after`)
 *   dan durasi respons diratakan (lib/auth/reset-routes.ts), sehingga waktu tidak membedakan kasus.
 * - Tautan dibangun dari APP_ORIGIN (bukan header Host, mencegah peracunan tautan). Tanpa SMTP atau APP_ORIGIN fitur
 *   ini nonaktif: halaman meminta menghubungi superadmin dan tidak ada token yang dibuat.
 * - Email reset TIDAK masuk email_outbox (isinya memuat token rahasia).
 * - Sukses: kebijakan kata sandi sama dengan R6 (checkPasswordStrength), akun dibuka kuncinya, SEMUA sesi dicabut,
 *   audit_log dicatat (tanpa email/token).
 */

export const RESET_TOKEN_TTL_MINUTES = 30
export const RESET_TOKEN_RE = /^[A-Za-z0-9_-]{43}$/

export const RESET_REQUEST_MESSAGE =
  'Bila email tersebut terdaftar sebagai admin aktif, tautan untuk mengatur ulang kata sandi telah dikirim. ' +
  `Periksa kotak masuk Anda. Tautan berlaku ${RESET_TOKEN_TTL_MINUTES} menit dan hanya bisa dipakai sekali.`
export const RESET_INVALID_MESSAGE = 'Tautan atur ulang tidak valid, sudah kedaluwarsa, atau sudah dipakai. Minta tautan baru.'
export const RESET_UNAVAILABLE_MESSAGE =
  'Atur ulang kata sandi lewat email belum tersedia. Hubungi superadmin untuk mereset kata sandi Anda.'
export const RESET_DONE_MESSAGE = 'Kata sandi diperbarui dan semua sesi lama dicabut. Silakan masuk dengan kata sandi baru.'

type Env = Record<string, string | undefined>

export function isResetTokenFormat(value: unknown): value is string {
  return typeof value === 'string' && RESET_TOKEN_RE.test(value)
}

export function hashResetToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex')
}

/** Origin untuk tautan reset: origin PERTAMA di APP_ORIGIN, atau null. */
export function resetLinkBase(env: Env = process.env): string | null {
  return allowedOrigins(env.APP_ORIGIN)[0] ?? null
}

export function isPasswordResetAvailable(env: Env = process.env): boolean {
  return activeSmtpConfig(env) !== null && resetLinkBase(env) !== null
}

type Ctx = { ip: string | null }

/**
 * Proses permintaan. Mengembalikan tugas kirim email (dijalankan pemanggil SETELAH respons) atau null.
 * Hasil tidak membedakan kasus bagi pemanggil HTTP (jawaban selalu RESET_REQUEST_MESSAGE).
 */
export async function requestPasswordReset(email: string, ctx: Ctx): Promise<{ deliver: (() => Promise<void>) | null }> {
  const ip = ctx.ip ? ctx.ip.slice(0, 45) : null
  const base = resetLinkBase()
  const rows = await db.select<{ id: number; nama: string; email: string; aktif: number }>(
    'SELECT id, nama, email, aktif FROM admins WHERE email = ? LIMIT 1',
    [email],
  )
  const row = rows[0]
  if (!row || Number(row.aktif) !== 1 || !base) {
    await writeAudit(db, { adminId: row ? Number(row.id) : null, ip }, {
      aksi: 'password_reset_diminta',
      entitas: 'admin',
      entitasId: row ? Number(row.id) : null,
      detail: row ? 'akun nonaktif; tanpa tautan' : 'akun tidak dikenal; tanpa tautan',
    })
    return { deliver: null }
  }
  const adminId = Number(row.id)
  const token = randomBytes(32).toString('base64url')
  await tx(async (t) => {
    // Token lama yang belum dipakai dibatalkan; baris kedaluwarsa > 1 hari dibersihkan.
    await t.run('DELETE FROM admin_password_resets WHERE admin_id = ? AND dipakai_pada IS NULL', [adminId])
    await t.run('DELETE FROM admin_password_resets WHERE kedaluwarsa < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY) LIMIT 1000')
    await t.run(
      `INSERT INTO admin_password_resets (admin_id, token_hash, kedaluwarsa, dibuat, ip)
       VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL ${RESET_TOKEN_TTL_MINUTES} MINUTE), UTC_TIMESTAMP(), ?)`,
      [adminId, hashResetToken(token), ip],
    )
    await writeAudit(t, { adminId, ip }, {
      aksi: 'password_reset_diminta',
      entitas: 'admin',
      entitasId: adminId,
      detail: `tautan dibuat (berlaku ${RESET_TOKEN_TTL_MINUTES} menit)`,
    })
  })
  const mail = composePasswordReset(row.nama, `${base}/admin/atur-ulang/${token}`, RESET_TOKEN_TTL_MINUTES)
  const to = row.email
  return {
    deliver: async () => {
      const r = await sendMail({ to, subject: mail.subjek, text: mail.teks, html: mail.html })
      if (r.ok) logMail('email terkirim', { jenis: 'password_reset' })
      else logMail('email gagal dikirim (tidak diantrekan; pengguna dapat meminta ulang)', { jenis: 'password_reset', galat: r.galat })
    },
  }
}

type ValidToken = { resetId: number; adminId: number; email: string; nama: string; hash: string }

const VALID_TOKEN_SQL = `SELECT r.id AS reset_id, r.admin_id, a.email, a.nama, a.kata_sandi_hash
   FROM admin_password_resets r JOIN admins a ON a.id = r.admin_id
  WHERE r.token_hash = ? AND r.dipakai_pada IS NULL AND r.kedaluwarsa > UTC_TIMESTAMP() AND a.aktif = 1
  LIMIT 1`

type ValidRow = { reset_id: number; admin_id: number; email: string; nama: string; kata_sandi_hash: string }

function toValid(r: ValidRow | undefined): ValidToken | null {
  return r ? { resetId: Number(r.reset_id), adminId: Number(r.admin_id), email: r.email, nama: r.nama, hash: r.kata_sandi_hash } : null
}

/** true bila token berformat benar, ada, belum dipakai, belum kedaluwarsa, akun aktif. Tidak memakai token. */
export async function isResetTokenValid(token: unknown): Promise<boolean> {
  if (!isResetTokenFormat(token)) return false
  const rows = await db.select<ValidRow>(VALID_TOKEN_SQL, [hashResetToken(token)])
  return rows.length > 0
}

export type CompleteResetResult =
  | { ok: true; sesiDicabut: number }
  | { ok: false; code: 'invalid_token' }
  | { ok: false; code: 'invalid'; field: 'baru' | 'konfirmasi'; reason: string }

/** Selesaikan reset. Kata sandi lemah/konfirmasi salah TIDAK memakai token (pengguna bisa mencoba lagi). */
export async function completePasswordReset(token: unknown, baru: unknown, konfirmasi: unknown, ctx: Ctx): Promise<CompleteResetResult> {
  if (!isResetTokenFormat(token)) return { ok: false, code: 'invalid_token' }
  if (typeof baru !== 'string' || baru.length === 0 || baru.length > 1024) {
    return { ok: false, code: 'invalid', field: 'baru', reason: 'Kata sandi baru wajib diisi.' }
  }
  if (typeof konfirmasi !== 'string' || konfirmasi !== baru) {
    return { ok: false, code: 'invalid', field: 'konfirmasi', reason: 'Konfirmasi tidak sama dengan kata sandi baru.' }
  }
  const tokenHash = hashResetToken(token)
  const found = toValid((await db.select<ValidRow>(VALID_TOKEN_SQL, [tokenHash]))[0])
  if (!found) return { ok: false, code: 'invalid_token' }
  const strength = checkPasswordStrength(baru, { email: found.email, nama: found.nama })
  if (!strength.ok) return { ok: false, code: 'invalid', field: 'baru', reason: strength.reason }
  if (await verifyPassword(baru, found.hash)) {
    return { ok: false, code: 'invalid', field: 'baru', reason: 'Kata sandi baru harus berbeda dari yang lama.' }
  }
  const newHash = await hashPassword(baru)
  const ip = ctx.ip ? ctx.ip.slice(0, 45) : null
  try {
    return await tx(async (t) => {
      // Periksa ulang dengan kunci baris: dua permintaan bersamaan dengan token yang sama -> hanya satu yang berhasil.
      const locked = toValid(
        (await t.select<ValidRow>(VALID_TOKEN_SQL.replace('LIMIT 1', 'LIMIT 1 FOR UPDATE'), [tokenHash]))[0],
      )
      if (!locked || locked.resetId !== found.resetId) throw new Abort('invalid_token')
      await t.run('UPDATE admin_password_resets SET dipakai_pada = UTC_TIMESTAMP() WHERE id = ? AND dipakai_pada IS NULL', [locked.resetId])
      await t.run('DELETE FROM admin_password_resets WHERE admin_id = ? AND dipakai_pada IS NULL', [locked.adminId])
      await t.run('UPDATE admins SET kata_sandi_hash = ?, gagal_login = 0, terkunci_sampai = NULL WHERE id = ?', [newHash, locked.adminId])
      const del = await t.run('DELETE FROM admin_sessions WHERE admin_id = ?', [locked.adminId])
      await writeAudit(t, { adminId: locked.adminId, ip }, {
        aksi: 'password_reset_selesai',
        entitas: 'admin',
        entitasId: locked.adminId,
        detail: `lewat tautan email; ${del.affectedRows} sesi dicabut`,
      })
      return { ok: true as const, sesiDicabut: del.affectedRows }
    })
  } catch (err) {
    if (err instanceof Abort) return { ok: false, code: 'invalid_token' }
    throw err
  }
}

/** Pembersihan berkala (mail:flush): token kedaluwarsa/dipakai lebih dari 1 hari lalu. */
export async function purgeOldResetTokens(): Promise<number> {
  const res = await db.run(
    `DELETE FROM admin_password_resets
      WHERE kedaluwarsa < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY)
         OR (dipakai_pada IS NOT NULL AND dipakai_pada < DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 DAY))
      LIMIT 5000`,
  )
  return res.affectedRows
}

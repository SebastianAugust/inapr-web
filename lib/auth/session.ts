/**
 * Sesi admin berbasis database (tabel admin_sessions).
 *
 * - Token = 32 byte acak (crypto.randomBytes), dikirim ke peramban sebagai cookie; DB hanya menyimpan
 *   SHA-256 token (token_hash). Kebocoran isi tabel tidak memberi token yang bisa dipakai.
 * - Kedaluwarsa menganggur 8 jam (kolom `kedaluwarsa`, digeser tiap aktivitas; penulisan dibatasi sekali per
 *   5 menit) dan mutlak 7 hari sejak `dibuat`.
 * - Dicabut saat logout, saat password diganti (setPasswordHash), dan saat akun nonaktif.
 *
 * Berkas ini murni logika + AuthStore (tanpa next/headers) agar bisa diuji dengan node:test.
 * Integrasi Next (cookies(), redirect) ada di lib/auth/dal.ts.
 */
import { createHash, randomBytes } from 'node:crypto'
import {
  type AdminRole,
  isProduction,
  isSessionTokenFormat,
  SESSION_ABSOLUTE_MS,
  SESSION_IDLE_MS,
  SESSION_TOUCH_THROTTLE_MS,
  sessionCookieName,
} from './constants.ts'
import type { AuthStore } from './store.ts'

export type AdminSession = {
  sessionId: number
  adminId: number
  nama: string
  email: string
  peran: AdminRole
  /** Batas mutlak sesi (dipakai sebagai Expires cookie). */
  absoluteExpires: Date
}

export function generateSessionToken(): string {
  return randomBytes(32).toString('base64url')
}

export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex')
}

export function absoluteExpiry(dibuat: Date): Date {
  return new Date(dibuat.getTime() + SESSION_ABSOLUTE_MS)
}

/** Kedaluwarsa menganggur baru: now + 8 jam, tetapi tidak melewati batas mutlak. */
export function idleExpiry(now: Date, dibuat: Date): Date {
  return new Date(Math.min(now.getTime() + SESSION_IDLE_MS, absoluteExpiry(dibuat).getTime()))
}

/** Tulis perpanjangan hanya bila bertambah ≥ 5 menit (throttle penulisan DB). */
export function shouldTouch(now: Date, dibuat: Date, kedaluwarsa: Date): boolean {
  return idleExpiry(now, dibuat).getTime() - kedaluwarsa.getTime() >= SESSION_TOUCH_THROTTLE_MS
}

export type CookieOptions = {
  httpOnly: true
  secure: boolean
  sameSite: 'strict'
  path: '/'
  expires: Date
}

/** Flag cookie sesi: HttpOnly; SameSite=Strict; Path=/; Secure di produksi (wajib untuk awalan __Host-). */
export function sessionCookieOptions(expires: Date, prod: boolean = isProduction()): CookieOptions {
  return { httpOnly: true, secure: prod, sameSite: 'strict', path: '/', expires }
}

/** Header Set-Cookie lengkap (dipakai tes & bila perlu di luar cookies()). */
export function serializeSessionCookie(value: string, expires: Date, prod: boolean = isProduction()): string {
  const o = sessionCookieOptions(expires, prod)
  const parts = [`${sessionCookieName(prod)}=${value}`, `Path=${o.path}`, `Expires=${o.expires.toUTCString()}`, 'HttpOnly', 'SameSite=Strict']
  if (o.secure) parts.push('Secure')
  return parts.join('; ')
}

export type CreatedSession = { token: string; expires: Date }

export async function createSession(
  store: AuthStore,
  adminId: number,
  ctx: { ip?: string | null; userAgent?: string | null; now?: Date } = {},
): Promise<CreatedSession> {
  const now = ctx.now ?? new Date()
  const token = generateSessionToken()
  await store.createSession({
    adminId,
    tokenHash: hashSessionToken(token),
    dibuat: now,
    kedaluwarsa: idleExpiry(now, now),
    ip: ctx.ip ? ctx.ip.slice(0, 45) : null,
    userAgent: ctx.userAgent ? ctx.userAgent.slice(0, 255) : null,
  })
  return { token, expires: absoluteExpiry(now) }
}

/**
 * Memvalidasi token dari cookie. Token tidak berformat / tidak ada / kedaluwarsa / akun nonaktif -> null.
 * Sesi kedaluwarsa atau milik akun nonaktif langsung dihapus. Galat DB dilempar (pemanggil memetakan ke 503).
 */
export async function validateSession(store: AuthStore, token: unknown, now: Date = new Date()): Promise<AdminSession | null> {
  if (!isSessionTokenFormat(token)) return null
  const row = await store.findSession(hashSessionToken(token))
  if (!row) return null
  const absolute = absoluteExpiry(row.dibuat)
  if (!row.aktif || row.kedaluwarsa.getTime() <= now.getTime() || absolute.getTime() <= now.getTime()) {
    await store.deleteSessionById(row.sessionId)
    return null
  }
  if (shouldTouch(now, row.dibuat, row.kedaluwarsa)) {
    await store.touchSession(row.sessionId, idleExpiry(now, row.dibuat))
  }
  return {
    sessionId: row.sessionId,
    adminId: row.adminId,
    nama: row.nama,
    email: row.email,
    peran: row.peran,
    absoluteExpires: absolute,
  }
}

/** Logout: hapus sesi milik token ini. Mengembalikan true bila ada yang dihapus. */
export async function revokeSession(store: AuthStore, token: unknown): Promise<boolean> {
  if (!isSessionTokenFormat(token)) return false
  return (await store.deleteSession(hashSessionToken(token))) > 0
}

/** Cabut semua sesi admin (mis. setelah password diganti dari luar setPasswordHash). */
export function revokeAllSessions(store: AuthStore, adminId: number): Promise<number> {
  return store.deleteSessionsOfAdmin(adminId)
}

/** Pembersihan sesi kedaluwarsa (menganggur atau mutlak). Dipanggil saat login sukses. */
export function cleanupExpiredSessions(store: AuthStore, now: Date = new Date()): Promise<number> {
  return store.deleteExpiredSessions(now)
}

/** Ganti password: simpan hash baru dan cabut semua sesi (pengguna wajib login ulang di semua perangkat). */
export async function changePassword(store: AuthStore, adminId: number, newHash: string, actorIp?: string | null): Promise<void> {
  await store.setPasswordHash(adminId, newHash)
  await store.audit({ adminId, aksi: 'password_diganti', entitas: 'admin', entitasId: adminId, detail: 'semua sesi dicabut', ip: actorIp ?? null })
}

export function hasRole(session: Pick<AdminSession, 'peran'>, role: AdminRole): boolean {
  // superadmin mencakup semua peran.
  return session.peran === 'superadmin' || session.peran === role
}

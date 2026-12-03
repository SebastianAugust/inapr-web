/**
 * Antarmuka penyimpanan autentikasi. Implementasi produksi: lib/auth/store-mysql.ts.
 * Tes unit memakai implementasi memori dengan semantik yang sama (tests/auth.unit.test.ts).
 */
import type { AdminRole } from './constants.ts'

export type AdminAuthRow = {
  id: number
  email: string
  nama: string
  peran: AdminRole
  aktif: boolean
  gagalLogin: number
  terkunciSampai: Date | null
  kataSandiHash: string
}

export type SessionRow = {
  sessionId: number
  adminId: number
  /** Kedaluwarsa menganggur (digeser tiap aktivitas, tidak melewati dibuat + 7 hari). */
  kedaluwarsa: Date
  dibuat: Date
  nama: string
  email: string
  peran: AdminRole
  aktif: boolean
}

export type NewSession = {
  adminId: number
  tokenHash: string
  kedaluwarsa: Date
  dibuat: Date
  ip: string | null
  userAgent: string | null
}

export type AuthAudit = {
  adminId: number | null
  aksi: string
  entitas: string
  entitasId?: string | number | null
  /** Tanpa password, token, atau email. */
  detail?: string | null
  ip?: string | null
}

export interface AuthStore {
  findAdminByEmail(email: string): Promise<AdminAuthRow | null>
  /**
   * Atomik: gagal_login + 1; bila mencapai `threshold`, set terkunci_sampai = lockUntil dan gagal_login = 0.
   * Mengembalikan true bila akun baru saja dikunci.
   */
  registerFailure(adminId: number, threshold: number, lockUntil: Date): Promise<boolean>
  /** gagal_login = 0, terkunci_sampai = NULL, login_terakhir = now; ganti hash bila `newHash` diisi (rehash). */
  registerSuccess(adminId: number, now: Date, newHash?: string): Promise<void>
  createSession(s: NewSession): Promise<void>
  findSession(tokenHash: string): Promise<SessionRow | null>
  touchSession(sessionId: number, kedaluwarsa: Date): Promise<void>
  deleteSession(tokenHash: string): Promise<number>
  deleteSessionById(sessionId: number): Promise<number>
  deleteSessionsOfAdmin(adminId: number): Promise<number>
  deleteExpiredSessions(now: Date): Promise<number>
  /** Ganti hash password dan cabut SEMUA sesi admin itu (satu transaksi). */
  setPasswordHash(adminId: number, hash: string): Promise<void>
  audit(entry: AuthAudit): Promise<void>
}

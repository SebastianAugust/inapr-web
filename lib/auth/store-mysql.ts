import 'server-only'
import { db, tx } from '../db.ts'
import { writeAudit } from '../audit.ts'
import type { AdminRole } from './constants.ts'
import type { AdminAuthRow, AuthAudit, AuthStore, NewSession, SessionRow } from './store.ts'

/** AuthStore di atas MySQL/MariaDB (lib/db.ts). Semua query terparameter; waktu dikirim sebagai Date (UTC). */

type AdminDbRow = {
  id: number
  email: string
  nama: string
  peran: AdminRole
  aktif: number
  gagal_login: number
  terkunci_sampai: Date | null
  kata_sandi_hash: string
}

type SessionDbRow = {
  id: number
  admin_id: number
  kedaluwarsa: Date
  dibuat: Date
  nama: string
  email: string
  peran: AdminRole
  aktif: number
}

export const mysqlAuthStore: AuthStore = {
  async findAdminByEmail(email): Promise<AdminAuthRow | null> {
    const rows = await db.select<AdminDbRow>(
      'SELECT id, email, nama, peran, aktif, gagal_login, terkunci_sampai, kata_sandi_hash FROM admins WHERE email = ? LIMIT 1',
      [email],
    )
    const r = rows[0]
    if (!r) return null
    return {
      id: Number(r.id),
      email: r.email,
      nama: r.nama,
      peran: r.peran,
      aktif: Number(r.aktif) === 1,
      gagalLogin: Number(r.gagal_login),
      terkunciSampai: r.terkunci_sampai,
      kataSandiHash: r.kata_sandi_hash,
    }
  },

  async registerFailure(adminId, threshold, lockUntil) {
    // Satu UPDATE atomik. terkunci_sampai ditulis lebih dulu dan memakai nilai gagal_login LAMA: benar baik pada
    // evaluasi kiri-ke-kanan MySQL/MariaDB maupun mode SIMULTANEOUS_ASSIGNMENT MariaDB.
    await db.run(
      `UPDATE admins
          SET terkunci_sampai = IF(gagal_login + 1 >= ?, ?, terkunci_sampai),
              gagal_login = IF(gagal_login + 1 >= ?, 0, gagal_login + 1)
        WHERE id = ?`,
      [threshold, lockUntil, threshold, adminId],
    )
    const rows = await db.select<{ terkunci_sampai: Date | null }>('SELECT terkunci_sampai FROM admins WHERE id = ?', [adminId])
    const t = rows[0]?.terkunci_sampai
    return !!t && Math.abs(t.getTime() - lockUntil.getTime()) < 1000
  },

  async registerSuccess(adminId, now, newHash) {
    if (newHash) {
      await db.run(
        'UPDATE admins SET gagal_login = 0, terkunci_sampai = NULL, login_terakhir = ?, kata_sandi_hash = ? WHERE id = ?',
        [now, newHash, adminId],
      )
    } else {
      await db.run('UPDATE admins SET gagal_login = 0, terkunci_sampai = NULL, login_terakhir = ? WHERE id = ?', [now, adminId])
    }
  },

  async createSession(s: NewSession) {
    await db.run(
      'INSERT INTO admin_sessions (admin_id, token_hash, kedaluwarsa, dibuat, ip, user_agent) VALUES (?, ?, ?, ?, ?, ?)',
      [s.adminId, s.tokenHash, s.kedaluwarsa, s.dibuat, s.ip, s.userAgent],
    )
  },

  async findSession(tokenHash): Promise<SessionRow | null> {
    const rows = await db.select<SessionDbRow>(
      `SELECT s.id, s.admin_id, s.kedaluwarsa, s.dibuat, a.nama, a.email, a.peran, a.aktif
         FROM admin_sessions s JOIN admins a ON a.id = s.admin_id
        WHERE s.token_hash = ? LIMIT 1`,
      [tokenHash],
    )
    const r = rows[0]
    if (!r) return null
    return {
      sessionId: Number(r.id),
      adminId: Number(r.admin_id),
      kedaluwarsa: r.kedaluwarsa,
      dibuat: r.dibuat,
      nama: r.nama,
      email: r.email,
      peran: r.peran,
      aktif: Number(r.aktif) === 1,
    }
  },

  async touchSession(sessionId, kedaluwarsa) {
    await db.run('UPDATE admin_sessions SET kedaluwarsa = ? WHERE id = ?', [kedaluwarsa, sessionId])
  },

  async deleteSession(tokenHash) {
    return (await db.run('DELETE FROM admin_sessions WHERE token_hash = ?', [tokenHash])).affectedRows
  },

  async deleteSessionById(sessionId) {
    return (await db.run('DELETE FROM admin_sessions WHERE id = ?', [sessionId])).affectedRows
  },

  async deleteSessionsOfAdmin(adminId) {
    return (await db.run('DELETE FROM admin_sessions WHERE admin_id = ?', [adminId])).affectedRows
  },

  async deleteExpiredSessions(now) {
    return (await db.run('DELETE FROM admin_sessions WHERE kedaluwarsa <= ? LIMIT 1000', [now])).affectedRows
  },

  async setPasswordHash(adminId, hash) {
    await tx(async (t) => {
      await t.run('UPDATE admins SET kata_sandi_hash = ?, gagal_login = 0, terkunci_sampai = NULL WHERE id = ?', [hash, adminId])
      await t.run('DELETE FROM admin_sessions WHERE admin_id = ?', [adminId])
    })
  },

  async audit(e: AuthAudit) {
    await writeAudit(db, { adminId: e.adminId, ip: e.ip ?? null }, { aksi: e.aksi, entitas: e.entitas, entitasId: e.entitasId, detail: e.detail })
  },
}

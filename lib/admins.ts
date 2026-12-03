import 'server-only'
import { db, DbError, tx, type Db } from './db.ts'
import { writeAudit, type Actor } from './audit.ts'
import { failFrom, type GuardFailCode } from './guard.ts'
import { oneOf, parseRowId, reqEmail, reqText } from './normalize.ts'
import { fail, ok, type Result } from './result.ts'
import { ADMIN_ROLES, type AdminRole } from './auth/constants.ts'
import { hashPassword } from './auth/password.ts'
import { generateTemporaryPassword, isSelfOperationBlocked, removesLastSuperadmin, type AdminOp } from './admin/accounts-core.ts'

/**
 * Manajemen akun admin (R7). Otorisasi (superadmin) WAJIB dicek pemanggil lewat requireRole/authorizeAction.
 * Password sementara dikembalikan SEKALI ke pemanggil untuk ditampilkan; tidak pernah dicatat di log/audit.
 * audit_log: aksi + id target (tanpa email/password).
 */

export type AdminAccount = {
  id: number
  email: string
  nama: string
  peran: AdminRole
  aktif: boolean
  login_terakhir: Date | null
  terkunci_sampai: Date | null
  created_at: Date
  sesi_aktif: number
  /** true bila terkunci_sampai di masa depan (dihitung di DB, UTC). */
  terkunci: boolean
}

type AccountRow = Omit<AdminAccount, 'aktif' | 'sesi_aktif' | 'terkunci'> & {
  aktif: number
  sesi_aktif: number | string
  terkunci: number | string
}

export type AccountFailCode = GuardFailCode | 'not_found' | 'self' | 'last_superadmin'

const LIST_SQL = `SELECT a.id, a.email, a.nama, a.peran, a.aktif, a.login_terakhir, a.terkunci_sampai, a.created_at,
        (SELECT COUNT(*) FROM admin_sessions s WHERE s.admin_id = a.id AND s.kedaluwarsa > UTC_TIMESTAMP()) AS sesi_aktif,
        (a.terkunci_sampai IS NOT NULL AND a.terkunci_sampai > UTC_TIMESTAMP()) AS terkunci
   FROM admins a`

function toAccount(r: AccountRow): AdminAccount {
  return {
    id: Number(r.id),
    email: r.email,
    nama: r.nama,
    peran: r.peran,
    aktif: Number(r.aktif) === 1,
    login_terakhir: r.login_terakhir,
    terkunci_sampai: r.terkunci_sampai,
    created_at: r.created_at,
    sesi_aktif: Number(r.sesi_aktif),
    terkunci: Number(r.terkunci) === 1,
  }
}

/** Jumlah admin kecil (pengurus organisasi), jadi tanpa paginasi; dibatasi 500. */
export async function listAdmins(): Promise<Result<{ items: AdminAccount[] }, GuardFailCode>> {
  try {
    const rows = await db.select<AccountRow>(`${LIST_SQL} ORDER BY a.aktif DESC, a.nama ASC, a.id ASC LIMIT 500`)
    return ok({ items: rows.map(toAccount) })
  } catch (err) {
    return failFrom('listAdmins', err)
  }
}

export async function getAdminAccount(id: number | string): Promise<Result<{ item: AdminAccount }, GuardFailCode | 'not_found'>> {
  const rowId = parseRowId(id)
  if (rowId === null) return fail('not_found')
  try {
    const rows = await db.select<AccountRow>(`${LIST_SQL} WHERE a.id = ?`, [rowId])
    return rows[0] ? ok({ item: toAccount(rows[0]) }) : fail('not_found')
  } catch (err) {
    return failFrom('getAdminAccount', err)
  }
}

/** Buat admin baru dengan password sementara (ditampilkan sekali). */
export async function createAdminAccount(
  input: { email: string; nama: string; peran: AdminRole },
  actor: Actor,
): Promise<Result<{ id: number; tempPassword: string }, GuardFailCode>> {
  try {
    const email = reqEmail(input.email)
    const nama = reqText(input.nama, 'nama', 200, 2)
    const peran = oneOf(input.peran, 'peran', ADMIN_ROLES)
    const tempPassword = generateTemporaryPassword()
    const hash = await hashPassword(tempPassword)
    return await tx(async (t) => {
      const res = await t.run('INSERT INTO admins (email, nama, kata_sandi_hash, peran, aktif) VALUES (?, ?, ?, ?, 1)', [
        email,
        nama,
        hash,
        peran,
      ])
      await writeAudit(t, actor, { aksi: 'admin.create', entitas: 'admins', entitasId: res.insertId, detail: `peran ${peran}` })
      return ok({ id: res.insertId, tempPassword })
    })
  } catch (err) {
    if (err instanceof DbError && err.code === 'duplicate') return fail('duplicate', 'email')
    return failFrom('createAdminAccount', err)
  }
}

type LockedTarget = { id: number; peran: AdminRole; aktif: boolean }

/** Kunci baris target + semua superadmin aktif (urutan id) agar pemeriksaan "superadmin terakhir" bebas balapan. */
async function lockTarget(t: Db, id: number) {
  const supers = await t.select<{ id: number }>(
    "SELECT id FROM admins WHERE peran = 'superadmin' AND aktif = 1 ORDER BY id FOR UPDATE",
  )
  const rows = await t.select<{ id: number; peran: AdminRole; aktif: number }>(
    'SELECT id, peran, aktif FROM admins WHERE id = ? FOR UPDATE',
    [id],
  )
  const r = rows[0]
  const target: LockedTarget | null = r ? { id: Number(r.id), peran: r.peran, aktif: Number(r.aktif) === 1 } : null
  return { target, superIds: supers.map((s) => Number(s.id)) }
}

class AccountAbort extends Error {
  code: AccountFailCode
  constructor(code: AccountFailCode) {
    super(code)
    this.name = 'AccountAbort'
    this.code = code
  }
}

function precheck(actor: Actor, id: number | string, op: AdminOp): number {
  const rowId = parseRowId(id)
  if (rowId === null) throw new AccountAbort('not_found')
  if (actor.adminId !== null && isSelfOperationBlocked(actor.adminId, rowId, op)) throw new AccountAbort('self')
  return rowId
}

function accountFail(op: string, err: unknown) {
  if (err instanceof AccountAbort) return fail(err.code)
  return failFrom(op, err)
}

/** Aktif/nonaktifkan. Menonaktifkan juga mencabut semua sesi akun itu. */
export async function setAdminActive(
  id: number | string,
  aktif: boolean,
  actor: Actor,
): Promise<Result<Record<never, never>, AccountFailCode>> {
  try {
    const rowId = precheck(actor, id, aktif ? 'activate' : 'deactivate')
    return await tx(async (t) => {
      const { target, superIds } = await lockTarget(t, rowId)
      if (!target) throw new AccountAbort('not_found')
      if (target.aktif === aktif) return ok({})
      if (removesLastSuperadmin(target, { aktif }, superIds)) throw new AccountAbort('last_superadmin')
      await t.run('UPDATE admins SET aktif = ?, gagal_login = 0, terkunci_sampai = NULL WHERE id = ?', [aktif ? 1 : 0, rowId])
      if (!aktif) await t.run('DELETE FROM admin_sessions WHERE admin_id = ?', [rowId])
      await writeAudit(t, actor, { aksi: aktif ? 'admin.activate' : 'admin.deactivate', entitas: 'admins', entitasId: rowId })
      return ok({})
    })
  } catch (err) {
    return accountFail('setAdminActive', err)
  }
}

/** Ganti peran. Peran dibaca ulang dari DB di setiap permintaan, jadi berlaku seketika tanpa mencabut sesi. */
export async function setAdminRole(
  id: number | string,
  peran: AdminRole,
  actor: Actor,
): Promise<Result<Record<never, never>, AccountFailCode>> {
  try {
    const rowId = precheck(actor, id, 'role')
    const next = oneOf(peran, 'peran', ADMIN_ROLES)
    return await tx(async (t) => {
      const { target, superIds } = await lockTarget(t, rowId)
      if (!target) throw new AccountAbort('not_found')
      if (target.peran === next) return ok({})
      if (removesLastSuperadmin(target, { peran: next }, superIds)) throw new AccountAbort('last_superadmin')
      await t.run('UPDATE admins SET peran = ? WHERE id = ?', [next, rowId])
      await writeAudit(t, actor, { aksi: 'admin.role', entitas: 'admins', entitasId: rowId, detail: `${target.peran} -> ${next}` })
      return ok({})
    })
  } catch (err) {
    return accountFail('setAdminRole', err)
  }
}

/** Reset password: password sementara baru, buka kunci, cabut semua sesi akun itu. */
export async function resetAdminPassword(
  id: number | string,
  actor: Actor,
): Promise<Result<{ tempPassword: string }, AccountFailCode>> {
  try {
    const rowId = precheck(actor, id, 'reset')
    const tempPassword = generateTemporaryPassword()
    const hash = await hashPassword(tempPassword)
    return await tx(async (t) => {
      const res = await t.run('UPDATE admins SET kata_sandi_hash = ?, gagal_login = 0, terkunci_sampai = NULL WHERE id = ?', [
        hash,
        rowId,
      ])
      if (res.affectedRows === 0) throw new AccountAbort('not_found')
      await t.run('DELETE FROM admin_sessions WHERE admin_id = ?', [rowId])
      await writeAudit(t, actor, { aksi: 'admin.password_reset', entitas: 'admins', entitasId: rowId, detail: 'semua sesi dicabut' })
      return ok({ tempPassword })
    })
  } catch (err) {
    return accountFail('resetAdminPassword', err)
  }
}

export async function revokeAdminSessions(
  id: number | string,
  actor: Actor,
): Promise<Result<{ count: number }, AccountFailCode>> {
  try {
    const rowId = precheck(actor, id, 'revoke')
    return await tx(async (t) => {
      const exists = await t.select<{ id: number }>('SELECT id FROM admins WHERE id = ?', [rowId])
      if (!exists[0]) throw new AccountAbort('not_found')
      const res = await t.run('DELETE FROM admin_sessions WHERE admin_id = ?', [rowId])
      await writeAudit(t, actor, { aksi: 'admin.sessions_revoke', entitas: 'admins', entitasId: rowId, detail: `${res.affectedRows} sesi` })
      return ok({ count: res.affectedRows })
    })
  } catch (err) {
    return accountFail('revokeAdminSessions', err)
  }
}

// ---------- ganti password sendiri ----------

/** Untuk changeOwnPasswordFlow: hash + konteks kekuatan; null bila akun tidak ada/nonaktif. */
export async function loadOwnPassword(adminId: number): Promise<{ hash: string; email: string; nama: string } | null> {
  const rows = await db.select<{ kata_sandi_hash: string; email: string; nama: string }>(
    'SELECT kata_sandi_hash, email, nama FROM admins WHERE id = ? AND aktif = 1',
    [adminId],
  )
  const r = rows[0]
  return r ? { hash: r.kata_sandi_hash, email: r.email, nama: r.nama } : null
}

/** Simpan hash baru, cabut semua sesi lain (sesi sekarang dipertahankan), audit. */
export async function saveOwnPassword(adminId: number, keepSessionId: number, hash: string, ip: string | null): Promise<void> {
  await tx(async (t) => {
    await t.run('UPDATE admins SET kata_sandi_hash = ?, gagal_login = 0, terkunci_sampai = NULL WHERE id = ?', [hash, adminId])
    const res = await t.run('DELETE FROM admin_sessions WHERE admin_id = ? AND id <> ?', [adminId, keepSessionId])
    await writeAudit(t, { adminId, ip }, {
      aksi: 'password_diganti',
      entitas: 'admin',
      entitasId: adminId,
      detail: `oleh pemilik; ${res.affectedRows} sesi lain dicabut`,
    })
  })
}

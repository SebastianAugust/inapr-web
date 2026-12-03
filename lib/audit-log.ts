import 'server-only'
import { db, type SqlValue } from './db.ts'
import { failFrom, type GuardFailCode } from './guard.ts'
import { InvalidInput, isValidDate, parseRowId } from './normalize.ts'
import { clampPage, ok, type Page, type Result } from './result.ts'

/**
 * Audit log (baca-saja, superadmin; R8). Tidak ada fungsi ubah/hapus di sini: baris audit hanya ditulis
 * oleh lib/audit.ts di dalam transaksi mutasinya.
 */

export type AuditRow = {
  id: number
  admin_id: number | null
  admin_nama: string | null
  aksi: string
  entitas: string
  entitas_id: string | null
  detail: string | null
  ip: string | null
  created_at: Date
}

export type AuditFilter = {
  adminId?: number
  aksi?: string
  /** Tanggal WIB (YYYY-MM-DD), inklusif. */
  dari?: string
  sampai?: string
  page?: number
  pageSize?: number
}

export const AUDIT_ACTION_RE = /^[a-z_]{1,30}(\.[a-z_]{1,30})?$/

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000

/** Awal hari WIB (YYYY-MM-DD) dalam UTC; `nextDay` = awal hari berikutnya (batas eksklusif). */
export function wibDayStartUtc(date: string, nextDay = false): Date {
  const [y, m, d] = date.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d + (nextDay ? 1 : 0)) - WIB_OFFSET_MS)
}

export async function listAuditLog(filter: AuditFilter = {}): Promise<Result<Page<AuditRow>, GuardFailCode>> {
  try {
    const where: string[] = []
    const params: SqlValue[] = []
    if (filter.adminId !== undefined) {
      const id = parseRowId(filter.adminId)
      if (id === null) throw new InvalidInput('admin')
      where.push('l.admin_id = ?')
      params.push(id)
    }
    if (filter.aksi !== undefined) {
      if (!AUDIT_ACTION_RE.test(filter.aksi)) throw new InvalidInput('aksi')
      where.push('l.aksi = ?')
      params.push(filter.aksi)
    }
    if (filter.dari !== undefined) {
      if (!isValidDate(filter.dari)) throw new InvalidInput('dari')
      where.push('l.created_at >= ?')
      params.push(wibDayStartUtc(filter.dari))
    }
    if (filter.sampai !== undefined) {
      if (!isValidDate(filter.sampai)) throw new InvalidInput('sampai')
      where.push('l.created_at < ?')
      params.push(wibDayStartUtc(filter.sampai, true))
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''
    const { page, pageSize, offset } = clampPage(filter.page, filter.pageSize)
    const [countRow] = await db.select<{ n: number }>(`SELECT COUNT(*) AS n FROM audit_log l ${whereSql}`, params)
    const rows = await db.select<AuditRow>(
      `SELECT l.id, l.admin_id, a.nama AS admin_nama, l.aksi, l.entitas, l.entitas_id, l.detail, l.ip, l.created_at
         FROM audit_log l LEFT JOIN admins a ON a.id = l.admin_id
         ${whereSql} ORDER BY l.created_at DESC, l.id DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    )
    return ok({
      items: rows.map((r) => ({ ...r, id: Number(r.id), admin_id: r.admin_id === null ? null : Number(r.admin_id) })),
      total: Number(countRow?.n ?? 0),
      page,
      pageSize,
    })
  } catch (err) {
    return failFrom('listAuditLog', err)
  }
}

/** Daftar nama aksi yang pernah tercatat (untuk pilihan filter), maks. 200. */
export async function listAuditActions(): Promise<Result<{ items: string[] }, GuardFailCode>> {
  try {
    const rows = await db.select<{ aksi: string }>('SELECT DISTINCT aksi FROM audit_log ORDER BY aksi LIMIT 200')
    return ok({ items: rows.map((r) => r.aksi).filter((a) => AUDIT_ACTION_RE.test(a)) })
  } catch (err) {
    return failFrom('listAuditActions', err)
  }
}

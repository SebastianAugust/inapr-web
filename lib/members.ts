import 'server-only'
import { db, tx, type SqlValue } from './db.ts'
import { writeAudit, type Actor } from './audit.ts'
import { failFrom, type GuardFailCode } from './guard.ts'
import { generateDynamicMemberId } from './id_generator.ts'
import {
  cleanText,
  escapeLike,
  InvalidInput,
  oneOf,
  optEmail,
  optInt,
  optText,
  parseRowId,
  reqBool,
  reqText,
} from './normalize.ts'
import { clampPage, fail, ok, type Page, type Result } from './result.ts'
import { currentYearWIB } from './rules.ts'

/**
 * Anggota.
 * PRIVAT (tidak pernah ke API publik): email, member_id, nomor_keanggotaan_lama, id internal, status selain Active.
 * nomor_keanggotaan_lama juga TIDAK ada di daftar admin default; hanya getMemberDetail({ includeLegacyNumber }).
 */

export const MEMBER_STATUSES = ['Pending', 'Active', 'Inactive', 'Rejected'] as const
export type MemberStatus = (typeof MEMBER_STATUSES)[number]

export const PUBLIC_MEMBER_LIMIT = 2000

/** DTO publik: HANYA nama dan institusi. */
export type PublicMember = { nama: string; institusi: string }

export type AdminMember = {
  id: number
  member_id: string | null
  nama: string
  email: string | null
  institusi: string | null
  tahun_daftar: number | null
  status: MemberStatus
  tampil_di_publik: boolean
  created_at: Date
  updated_at: Date
}

export type AdminMemberDetail = AdminMember & { nomor_keanggotaan_lama?: string | null }

type MemberRow = Omit<AdminMember, 'tampil_di_publik'> & { tampil_di_publik: number }

const ADMIN_COLUMNS =
  'id, member_id, nama, email, institusi, tahun_daftar, status, tampil_di_publik, created_at, updated_at'

function toAdminMember(r: MemberRow): AdminMember {
  return {
    id: Number(r.id),
    member_id: r.member_id,
    nama: r.nama,
    email: r.email,
    institusi: r.institusi,
    tahun_daftar: r.tahun_daftar === null ? null : Number(r.tahun_daftar),
    status: r.status,
    tampil_di_publik: Number(r.tampil_di_publik) === 1,
    created_at: r.created_at,
    updated_at: r.updated_at,
  }
}

const MAX_YEAR = 2100
const MIN_YEAR = 1990

// ---------- publik ----------

/**
 * Daftar anggota publik (GET /api/public/members): hanya Active + tampil_di_publik, kolom nama & institusi,
 * urut nama, maks. 2000. Pencarian dilakukan di klien (landing).
 */
export async function getPublicMemberList(): Promise<Result<{ items: PublicMember[] }, GuardFailCode>> {
  try {
    const rows = await db.select<{ nama: string; institusi: string | null }>(
      `SELECT nama, institusi FROM members
        WHERE status = 'Active' AND tampil_di_publik = 1
        ORDER BY nama ASC, id ASC
        LIMIT ${PUBLIC_MEMBER_LIMIT}`,
    )
    // Pilih field secara eksplisit: tidak ada kolom lain yang bisa ikut terserialisasi.
    return ok({ items: rows.map((r) => ({ nama: r.nama, institusi: r.institusi ?? '' })) })
  } catch (err) {
    return failFrom('getPublicMemberList', err)
  }
}

// ---------- admin ----------

export type NewMemberInput = {
  nama: string
  email?: string | null
  institusi?: string | null
  tahun_daftar?: number | null
  tampil_di_publik?: boolean
}

/** Admin menambah anggota langsung (Active, Member ID diterbitkan atomik dalam transaksi yang sama). */
export async function registerNewMember(
  input: NewMemberInput,
  actor: Actor,
): Promise<Result<{ id: number; member_id: string }, GuardFailCode>> {
  try {
    const nama = reqText(input.nama, 'nama', 200, 2)
    const email = optEmail(input.email)
    const institusi = optText(input.institusi, 'institusi', 200, 2)
    const tahun = optInt(input.tahun_daftar, 'tahun_daftar', MIN_YEAR, MAX_YEAR)
    const tampil = input.tampil_di_publik === undefined ? true : reqBool(input.tampil_di_publik, 'tampil_di_publik')

    return await tx(async (t) => {
      const memberId = await generateDynamicMemberId(t, tahun ?? currentYearWIB())
      const res = await t.run(
        `INSERT INTO members (member_id, nama, email, institusi, tahun_daftar, status, tampil_di_publik)
         VALUES (?, ?, ?, ?, ?, 'Active', ?)`,
        [memberId, nama, email, institusi, tahun, tampil ? 1 : 0],
      )
      await writeAudit(t, actor, { aksi: 'member.create', entitas: 'members', entitasId: res.insertId, detail: `member_id ${memberId}` })
      return ok({ id: res.insertId, member_id: memberId })
    })
  } catch (err) {
    return failFrom('registerNewMember', err)
  }
}

export type MemberListFilter = {
  q?: string
  status?: MemberStatus
  tampil_di_publik?: boolean
  page?: number
  pageSize?: number
}

function memberWhere(filter: MemberListFilter): { whereSql: string; params: SqlValue[] } {
  const where: string[] = []
  const params: SqlValue[] = []
  if (filter.status !== undefined) {
    where.push('status = ?')
    params.push(oneOf(filter.status, 'status', MEMBER_STATUSES))
  }
  if (filter.tampil_di_publik !== undefined) {
    where.push('tampil_di_publik = ?')
    params.push(reqBool(filter.tampil_di_publik, 'tampil_di_publik') ? 1 : 0)
  }
  const q = typeof filter.q === 'string' ? cleanText(filter.q).slice(0, 100) : ''
  if (q) {
    const like = `%${escapeLike(q)}%`
    where.push('(nama LIKE ? OR email LIKE ? OR institusi LIKE ? OR member_id LIKE ?)')
    params.push(like, like, like, like)
  }
  return { whereSql: where.length ? `WHERE ${where.join(' AND ')}` : '', params }
}

export const MEMBER_EXPORT_LIMIT = 10_000

export type MemberExportRow = {
  nama: string
  institusi: string | null
  email: string | null
  status: MemberStatus
  tahun_daftar: number | null
}

/**
 * Ekspor CSV (admin): HANYA nama, institusi, email, status, tahun_daftar (tanpa member_id, nomor lama).
 * Email ikut sejak R14 (keputusan pemilik proyek; lihat docs/AUDIT-KEAMANAN.md).
 * Filter sama dengan listMembers; maks. 10.000 baris. Ekspor dicatat di audit_log (jumlah baris saja).
 */
export async function exportMembers(
  filter: Omit<MemberListFilter, 'page' | 'pageSize'>,
  actor: Actor,
): Promise<Result<{ items: MemberExportRow[]; truncated: boolean }, GuardFailCode>> {
  try {
    const { whereSql, params } = memberWhere(filter)
    const rows = await db.select<MemberExportRow>(
      `SELECT nama, institusi, email, status, tahun_daftar FROM members ${whereSql} ORDER BY nama ASC, id ASC LIMIT ?`,
      [...params, MEMBER_EXPORT_LIMIT + 1],
    )
    const truncated = rows.length > MEMBER_EXPORT_LIMIT
    const items = rows.slice(0, MEMBER_EXPORT_LIMIT).map((r) => ({
      nama: r.nama,
      institusi: r.institusi,
      email: r.email,
      status: r.status,
      tahun_daftar: r.tahun_daftar === null ? null : Number(r.tahun_daftar),
    }))
    await writeAudit(db, actor, { aksi: 'member.export', entitas: 'members', detail: `csv ${items.length} baris` })
    return ok({ items, truncated })
  } catch (err) {
    return failFrom('exportMembers', err)
  }
}

/** Daftar/cari anggota untuk admin (tanpa nomor_keanggotaan_lama). LIKE di-escape, nilai lewat parameter. */
export async function listMembers(filter: MemberListFilter = {}): Promise<Result<Page<AdminMember>, GuardFailCode>> {
  try {
    const { whereSql, params } = memberWhere(filter)
    const { page, pageSize, offset } = clampPage(filter.page, filter.pageSize)
    const [countRow] = await db.select<{ n: number }>(`SELECT COUNT(*) AS n FROM members ${whereSql}`, params)
    const rows = await db.select<MemberRow>(
      `SELECT ${ADMIN_COLUMNS} FROM members ${whereSql} ORDER BY nama ASC, id ASC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    )
    return ok({ items: rows.map(toAdminMember), total: Number(countRow?.n ?? 0), page, pageSize })
  } catch (err) {
    return failFrom('listMembers', err)
  }
}

/** Detail anggota. includeLegacyNumber hanya untuk superadmin (diputuskan pemanggil, R7). */
export async function getMemberDetail(
  id: number | string,
  opts: { includeLegacyNumber?: boolean } = {},
): Promise<Result<{ item: AdminMemberDetail }, GuardFailCode | 'not_found'>> {
  const rowId = parseRowId(id)
  if (rowId === null) return fail('not_found')
  try {
    const cols = opts.includeLegacyNumber ? `${ADMIN_COLUMNS}, nomor_keanggotaan_lama` : ADMIN_COLUMNS
    const rows = await db.select<MemberRow & { nomor_keanggotaan_lama?: string | null }>(
      `SELECT ${cols} FROM members WHERE id = ?`,
      [rowId],
    )
    const r = rows[0]
    if (!r) return fail('not_found')
    const item: AdminMemberDetail = toAdminMember(r)
    if (opts.includeLegacyNumber) item.nomor_keanggotaan_lama = r.nomor_keanggotaan_lama ?? null
    return ok({ item })
  } catch (err) {
    return failFrom('getMemberDetail', err)
  }
}

export type MemberPatch = {
  nama?: string
  email?: string | null
  institusi?: string | null
  tahun_daftar?: number | null
  tampil_di_publik?: boolean
}

/** Ubah data anggota (status lewat setMemberStatus). undefined = tidak diubah, null = dikosongkan. */
export async function updateMember(
  id: number | string,
  patch: MemberPatch,
  actor: Actor,
): Promise<Result<Record<never, never>, GuardFailCode | 'not_found'>> {
  const rowId = parseRowId(id)
  if (rowId === null) return fail('not_found')
  try {
    const sets: string[] = []
    const params: SqlValue[] = []
    const changed: string[] = []
    if (patch.nama !== undefined) {
      sets.push('nama = ?')
      params.push(reqText(patch.nama, 'nama', 200, 2))
      changed.push('nama')
    }
    if (patch.email !== undefined) {
      sets.push('email = ?')
      params.push(optEmail(patch.email))
      changed.push('email')
    }
    if (patch.institusi !== undefined) {
      sets.push('institusi = ?')
      params.push(optText(patch.institusi, 'institusi', 200, 2))
      changed.push('institusi')
    }
    if (patch.tahun_daftar !== undefined) {
      sets.push('tahun_daftar = ?')
      params.push(optInt(patch.tahun_daftar, 'tahun_daftar', MIN_YEAR, MAX_YEAR))
      changed.push('tahun_daftar')
    }
    if (patch.tampil_di_publik !== undefined) {
      sets.push('tampil_di_publik = ?')
      params.push(reqBool(patch.tampil_di_publik, 'tampil_di_publik') ? 1 : 0)
      changed.push('tampil_di_publik')
    }
    if (sets.length === 0) return ok({})

    return await tx(async (t) => {
      const cur = await t.select<{ status: MemberStatus }>('SELECT status FROM members WHERE id = ? FOR UPDATE', [rowId])
      if (!cur[0]) return fail('not_found')
      // Aturan: anggota berstatus Pending wajib punya email.
      if (cur[0].status === 'Pending' && patch.email !== undefined && params[changed.indexOf('email')] === null) {
        throw new InvalidInput('email')
      }
      await t.run(`UPDATE members SET ${sets.join(', ')}, updated_at = UTC_TIMESTAMP() WHERE id = ?`, [...params, rowId])
      // Detail audit hanya nama field, bukan nilainya (bisa data pribadi).
      await writeAudit(t, actor, { aksi: 'member.update', entitas: 'members', entitasId: rowId, detail: `field: ${changed.join(', ')}` })
      return ok({})
    })
  } catch (err) {
    return failFrom('updateMember', err)
  }
}

/** Ubah status anggota. Pending membutuhkan email. Tidak menerbitkan Member ID (itu lewat verifyRegistration/registerNewMember). */
export async function setMemberStatus(
  id: number | string,
  status: MemberStatus,
  actor: Actor,
): Promise<Result<Record<never, never>, GuardFailCode | 'not_found'>> {
  const rowId = parseRowId(id)
  if (rowId === null) return fail('not_found')
  try {
    const next = oneOf(status, 'status', MEMBER_STATUSES)
    return await tx(async (t) => {
      const cur = await t.select<{ status: MemberStatus; email: string | null }>(
        'SELECT status, email FROM members WHERE id = ? FOR UPDATE',
        [rowId],
      )
      const row = cur[0]
      if (!row) return fail('not_found')
      if (row.status === next) return ok({})
      if (next === 'Pending' && !row.email) return fail('invalid', 'email')
      await t.run('UPDATE members SET status = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?', [next, rowId])
      await writeAudit(t, actor, { aksi: 'member.status', entitas: 'members', entitasId: rowId, detail: `${row.status} -> ${next}` })
      return ok({})
    })
  } catch (err) {
    return failFrom('setMemberStatus', err)
  }
}

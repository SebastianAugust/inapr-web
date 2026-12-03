import 'server-only'
import { db, tx, type SqlValue } from './db.ts'
import { writeAudit, type Actor } from './audit.ts'
import { failFrom, type GuardFailCode } from './guard.ts'
import { cleanText, escapeLike, InvalidInput, oneOf, optHttpUrl, optInt, optText, parseRowId, reqBool, reqText } from './normalize.ts'
import { clampPage, fail, ok, type Page, type Result } from './result.ts'
import { PUBLICATION_TYPES, type PublicationType } from './content-constants.ts'

/**
 * Publikasi (GET /api/public/publications) + CRUD admin.
 * Skema publikasi tidak punya slug: detail publik memakai id (kontrak: id string|number).
 */

export const PUBLIC_PUBLICATION_LIMIT = 500
export { PUBLICATION_TYPES, type PublicationType }

export type PublicPublication = {
  id: number
  judul: string
  penulis: string | null
  tahun: number | null
  jenis: PublicationType
  sumber: string | null
  url: string | null
}
export type AdminPublication = PublicPublication & { terbit: boolean; created_at: Date; updated_at: Date }

const PUBLIC_COLUMNS = 'id, judul, penulis, tahun, jenis, sumber, url'

function toPublic(r: PublicPublication): PublicPublication {
  return {
    id: Number(r.id),
    judul: r.judul,
    penulis: r.penulis,
    tahun: r.tahun === null ? null : Number(r.tahun),
    jenis: r.jenis,
    sumber: r.sumber,
    url: r.url,
  }
}

/** Daftar publik: hanya terbit, tahun terbaru dulu (tanpa tahun di akhir), maks. 500. */
export async function getPublicPublications(): Promise<Result<{ items: PublicPublication[] }, GuardFailCode>> {
  try {
    const rows = await db.select<PublicPublication>(
      `SELECT ${PUBLIC_COLUMNS} FROM publications WHERE terbit = 1
        ORDER BY tahun IS NULL, tahun DESC, id DESC LIMIT ${PUBLIC_PUBLICATION_LIMIT}`,
    )
    return ok({ items: rows.map(toPublic) })
  } catch (err) {
    return failFrom('getPublicPublications', err)
  }
}

export async function getPublicPublication(id: number | string): Promise<Result<{ item: PublicPublication }, GuardFailCode | 'not_found'>> {
  const rowId = parseRowId(id)
  if (rowId === null) return fail('not_found')
  try {
    const rows = await db.select<PublicPublication>(`SELECT ${PUBLIC_COLUMNS} FROM publications WHERE id = ? AND terbit = 1`, [rowId])
    return rows[0] ? ok({ item: toPublic(rows[0]) }) : fail('not_found')
  } catch (err) {
    return failFrom('getPublicPublication', err)
  }
}

// ---------- admin ----------

export type PublicationInput = Partial<{
  judul: string
  penulis: string | null
  tahun: number | null
  jenis: PublicationType
  sumber: string | null
  url: string | null
  terbit: boolean
}>

const PARSERS: Record<keyof PublicationInput, (v: unknown) => SqlValue> = {
  judul: (v) => reqText(v, 'judul', 300),
  penulis: (v) => optText(v, 'penulis', 300),
  tahun: (v) => optInt(v, 'tahun', 1900, 2100),
  jenis: (v) => oneOf(v, 'jenis', PUBLICATION_TYPES),
  sumber: (v) => optText(v, 'sumber', 300),
  url: (v) => optHttpUrl(v, 'url'),
  terbit: (v) => (reqBool(v, 'terbit') ? 1 : 0),
}

function parse(input: PublicationInput): Map<string, SqlValue> {
  const out = new Map<string, SqlValue>()
  for (const key of Object.keys(PARSERS) as (keyof PublicationInput)[]) {
    if (input[key] !== undefined) out.set(key, PARSERS[key](input[key]))
  }
  return out
}

const ADMIN_COLUMNS = `${PUBLIC_COLUMNS}, terbit, created_at, updated_at`
type AdminRow = PublicPublication & { terbit: number; created_at: Date; updated_at: Date }

function toAdmin(r: AdminRow): AdminPublication {
  return { ...toPublic(r), terbit: Number(r.terbit) === 1, created_at: r.created_at, updated_at: r.updated_at }
}

export async function listPublicationsAdmin(
  filter: { terbit?: boolean; jenis?: PublicationType; q?: string; page?: number; pageSize?: number } = {},
): Promise<Result<Page<AdminPublication>, GuardFailCode>> {
  try {
    const params: SqlValue[] = []
    const where: string[] = []
    if (filter.terbit !== undefined) {
      where.push('terbit = ?')
      params.push(reqBool(filter.terbit, 'terbit') ? 1 : 0)
    }
    if (filter.jenis !== undefined) {
      where.push('jenis = ?')
      params.push(oneOf(filter.jenis, 'jenis', PUBLICATION_TYPES))
    }
    const q = typeof filter.q === 'string' ? cleanText(filter.q).slice(0, 100) : ''
    if (q) {
      const like = `%${escapeLike(q)}%`
      where.push('(judul LIKE ? OR penulis LIKE ? OR sumber LIKE ?)')
      params.push(like, like, like)
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''
    const { page, pageSize, offset } = clampPage(filter.page, filter.pageSize)
    const [countRow] = await db.select<{ n: number }>(`SELECT COUNT(*) AS n FROM publications ${whereSql}`, params)
    const rows = await db.select<AdminRow>(
      `SELECT ${ADMIN_COLUMNS} FROM publications ${whereSql} ORDER BY tahun IS NULL, tahun DESC, id DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    )
    return ok({ items: rows.map(toAdmin), total: Number(countRow?.n ?? 0), page, pageSize })
  } catch (err) {
    return failFrom('listPublicationsAdmin', err)
  }
}

export async function getPublicationAdmin(id: number | string): Promise<Result<{ item: AdminPublication }, GuardFailCode | 'not_found'>> {
  const rowId = parseRowId(id)
  if (rowId === null) return fail('not_found')
  try {
    const rows = await db.select<AdminRow>(`SELECT ${ADMIN_COLUMNS} FROM publications WHERE id = ?`, [rowId])
    return rows[0] ? ok({ item: toAdmin(rows[0]) }) : fail('not_found')
  } catch (err) {
    return failFrom('getPublicationAdmin', err)
  }
}

export async function createPublication(input: PublicationInput, actor: Actor): Promise<Result<{ id: number }, GuardFailCode>> {
  try {
    const fields = parse(input)
    if (!fields.has('judul')) throw new InvalidInput('judul')
    const cols = [...fields.keys()]
    return await tx(async (t) => {
      const res = await t.run(`INSERT INTO publications (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, [
        ...fields.values(),
      ])
      await writeAudit(t, actor, { aksi: 'publication.create', entitas: 'publications', entitasId: res.insertId })
      return ok({ id: res.insertId })
    })
  } catch (err) {
    return failFrom('createPublication', err)
  }
}

export async function updatePublication(
  id: number | string,
  input: PublicationInput,
  actor: Actor,
): Promise<Result<Record<never, never>, GuardFailCode | 'not_found'>> {
  const rowId = parseRowId(id)
  if (rowId === null) return fail('not_found')
  try {
    const fields = parse(input)
    if (fields.size === 0) return ok({})
    return await tx(async (t) => {
      const sets = [...fields.keys()].map((c) => `${c} = ?`).join(', ')
      const res = await t.run(`UPDATE publications SET ${sets}, updated_at = UTC_TIMESTAMP() WHERE id = ?`, [...fields.values(), rowId])
      if (res.affectedRows === 0) return fail('not_found')
      await writeAudit(t, actor, {
        aksi: 'publication.update',
        entitas: 'publications',
        entitasId: rowId,
        detail: `field: ${[...fields.keys()].join(', ')}`,
      })
      return ok({})
    })
  } catch (err) {
    return failFrom('updatePublication', err)
  }
}

export async function deletePublication(
  id: number | string,
  actor: Actor,
): Promise<Result<Record<never, never>, GuardFailCode | 'not_found'>> {
  const rowId = parseRowId(id)
  if (rowId === null) return fail('not_found')
  try {
    return await tx(async (t) => {
      const res = await t.run('DELETE FROM publications WHERE id = ?', [rowId])
      if (res.affectedRows === 0) return fail('not_found')
      await writeAudit(t, actor, { aksi: 'publication.delete', entitas: 'publications', entitasId: rowId })
      return ok({})
    })
  } catch (err) {
    return failFrom('deletePublication', err)
  }
}

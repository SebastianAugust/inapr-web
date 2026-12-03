import 'server-only'
import { db, tx, type SqlValue } from './db.ts'
import { writeAudit, type Actor } from './audit.ts'
import { failFrom, type GuardFailCode } from './guard.ts'
import { cleanText, escapeLike, InvalidInput, optHttpUrl, optText, parseRowId, reqDate, reqText } from './normalize.ts'
import { clampPage, fail, ok, type Page, type Result } from './result.ts'

/** Arsip webinar lama (GET /api/public/archives) + CRUD admin. */

export const PUBLIC_ARCHIVE_LIMIT = 500

export type PublicArchive = {
  tanggal: string
  waktu: string | null
  penyaji: string | null
  institusi: string | null
  tema: string
  youtube_url: string | null
  materi_url: string | null
}

export type AdminArchive = PublicArchive & { id: number; created_at: Date; updated_at: Date }

/** Daftar publik, tanggal terbaru dulu, maks. 500. Kolom eksplisit sesuai kontrak (tanpa id). */
export async function getActivityArchives(): Promise<Result<{ items: PublicArchive[] }, GuardFailCode>> {
  try {
    const rows = await db.select<PublicArchive>(
      `SELECT tanggal, waktu, penyaji, institusi, tema, youtube_url, materi_url
         FROM activity_archives ORDER BY tanggal DESC, id DESC LIMIT ${PUBLIC_ARCHIVE_LIMIT}`,
    )
    return ok({
      items: rows.map((r) => ({
        tanggal: r.tanggal,
        waktu: r.waktu,
        penyaji: r.penyaji,
        institusi: r.institusi,
        tema: r.tema,
        youtube_url: r.youtube_url,
        materi_url: r.materi_url,
      })),
    })
  } catch (err) {
    return failFrom('getActivityArchives', err)
  }
}

const ADMIN_COLUMNS = 'id, tanggal, waktu, penyaji, institusi, tema, youtube_url, materi_url, created_at, updated_at'

/** Daftar admin (dengan id), cari tema/penyaji/institusi, paginasi. */
export async function listArchivesAdmin(
  filter: { q?: string; page?: number; pageSize?: number } = {},
): Promise<Result<Page<AdminArchive>, GuardFailCode>> {
  try {
    const params: SqlValue[] = []
    let whereSql = ''
    const q = typeof filter.q === 'string' ? cleanText(filter.q).slice(0, 100) : ''
    if (q) {
      const like = `%${escapeLike(q)}%`
      whereSql = 'WHERE (tema LIKE ? OR penyaji LIKE ? OR institusi LIKE ?)'
      params.push(like, like, like)
    }
    const { page, pageSize, offset } = clampPage(filter.page, filter.pageSize)
    const [countRow] = await db.select<{ n: number }>(`SELECT COUNT(*) AS n FROM activity_archives ${whereSql}`, params)
    const rows = await db.select<AdminArchive>(
      `SELECT ${ADMIN_COLUMNS} FROM activity_archives ${whereSql} ORDER BY tanggal DESC, id DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    )
    return ok({ items: rows.map((r) => ({ ...r, id: Number(r.id) })), total: Number(countRow?.n ?? 0), page, pageSize })
  } catch (err) {
    return failFrom('listArchivesAdmin', err)
  }
}

export async function getArchiveAdmin(id: number | string): Promise<Result<{ item: AdminArchive }, GuardFailCode | 'not_found'>> {
  const rowId = parseRowId(id)
  if (rowId === null) return fail('not_found')
  try {
    const rows = await db.select<AdminArchive>(`SELECT ${ADMIN_COLUMNS} FROM activity_archives WHERE id = ?`, [rowId])
    return rows[0] ? ok({ item: { ...rows[0], id: Number(rows[0].id) } }) : fail('not_found')
  } catch (err) {
    return failFrom('getArchiveAdmin', err)
  }
}

export type ArchiveInput = Partial<{
  tanggal: string
  waktu: string | null
  penyaji: string | null
  institusi: string | null
  tema: string
  youtube_url: string | null
  materi_url: string | null
}>

const PARSERS: Record<keyof ArchiveInput, (v: unknown) => SqlValue> = {
  tanggal: (v) => reqDate(v, 'tanggal'),
  waktu: (v) => optText(v, 'waktu', 40),
  penyaji: (v) => optText(v, 'penyaji', 200),
  institusi: (v) => optText(v, 'institusi', 200),
  tema: (v) => reqText(v, 'tema', 300),
  youtube_url: (v) => optHttpUrl(v, 'youtube_url'),
  materi_url: (v) => optHttpUrl(v, 'materi_url'),
}

function parse(input: ArchiveInput, requireAll: boolean): Map<string, SqlValue> {
  const out = new Map<string, SqlValue>()
  for (const key of Object.keys(PARSERS) as (keyof ArchiveInput)[]) {
    const v = input[key]
    if (v === undefined) {
      if (requireAll && (key === 'tanggal' || key === 'tema')) throw new InvalidInput(key)
      continue
    }
    out.set(key, PARSERS[key](v))
  }
  return out
}

export async function createActivityArchive(input: ArchiveInput, actor: Actor): Promise<Result<{ id: number }, GuardFailCode>> {
  try {
    const fields = parse(input, true)
    const cols = [...fields.keys()]
    return await tx(async (t) => {
      const res = await t.run(
        `INSERT INTO activity_archives (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
        [...fields.values()],
      )
      await writeAudit(t, actor, { aksi: 'archive.create', entitas: 'activity_archives', entitasId: res.insertId })
      return ok({ id: res.insertId })
    })
  } catch (err) {
    return failFrom('createActivityArchive', err)
  }
}

export async function updateActivityArchive(
  id: number | string,
  input: ArchiveInput,
  actor: Actor,
): Promise<Result<Record<never, never>, GuardFailCode | 'not_found'>> {
  const rowId = parseRowId(id)
  if (rowId === null) return fail('not_found')
  try {
    const fields = parse(input, false)
    if (fields.size === 0) return ok({})
    return await tx(async (t) => {
      const sets = [...fields.keys()].map((c) => `${c} = ?`).join(', ')
      const res = await t.run(`UPDATE activity_archives SET ${sets}, updated_at = UTC_TIMESTAMP() WHERE id = ?`, [
        ...fields.values(),
        rowId,
      ])
      if (res.affectedRows === 0) return fail('not_found')
      await writeAudit(t, actor, {
        aksi: 'archive.update',
        entitas: 'activity_archives',
        entitasId: rowId,
        detail: `field: ${[...fields.keys()].join(', ')}`,
      })
      return ok({})
    })
  } catch (err) {
    return failFrom('updateActivityArchive', err)
  }
}

export async function deleteActivityArchive(
  id: number | string,
  actor: Actor,
): Promise<Result<Record<never, never>, GuardFailCode | 'not_found'>> {
  const rowId = parseRowId(id)
  if (rowId === null) return fail('not_found')
  try {
    return await tx(async (t) => {
      const res = await t.run('DELETE FROM activity_archives WHERE id = ?', [rowId])
      if (res.affectedRows === 0) return fail('not_found')
      await writeAudit(t, actor, { aksi: 'archive.delete', entitas: 'activity_archives', entitasId: rowId })
      return ok({})
    })
  } catch (err) {
    return failFrom('deleteActivityArchive', err)
  }
}

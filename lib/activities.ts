import 'server-only'
import { db, tx, type SqlValue } from './db.ts'
import { writeAudit, type Actor } from './audit.ts'
import { failFrom, type GuardFailCode } from './guard.ts'
import { cleanText, escapeLike, InvalidInput, isValidDate, optDate, optHttpUrl, optMultiline, optText, parseRowId, reqBool, reqText } from './normalize.ts'
import { clampPage, fail, ok, type Page, type Result } from './result.ts'

/** Kegiatan (katalog publik + CRUD admin untuk R8). */

export const PUBLIC_ACTIVITY_LIMIT = 1000

/** DTO publik sesuai KONTRAK-DATA (GET /api/public/activities). */
export type PublicActivity = {
  id: number
  jenis: string
  tanggal: string | null
  tanggal_selesai: string | null
  waktu: string | null
  tema: string
  penyaji: string | null
  institusi: string | null
  lokasi: string | null
  deskripsi: string | null
  youtube_url: string | null
  materi_url: string | null
  pendaftaran_dibuka: boolean
}

export type AdminActivity = PublicActivity & {
  terbit: boolean
  jumlah_peserta: number
  created_at: Date
  updated_at: Date
}

const PUBLIC_COLUMNS =
  'a.id, a.jenis, a.tanggal, a.tanggal_selesai, a.waktu, a.tema, a.penyaji, a.institusi, a.lokasi, a.deskripsi, a.youtube_url, a.materi_url, a.pendaftaran_dibuka'

type PublicRow = Omit<PublicActivity, 'pendaftaran_dibuka'> & { pendaftaran_dibuka: number }

function toPublic(r: PublicRow): PublicActivity {
  return {
    id: Number(r.id),
    jenis: r.jenis,
    tanggal: r.tanggal,
    tanggal_selesai: r.tanggal_selesai,
    waktu: r.waktu,
    tema: r.tema,
    penyaji: r.penyaji,
    institusi: r.institusi,
    lokasi: r.lokasi,
    deskripsi: r.deskripsi,
    youtube_url: r.youtube_url,
    materi_url: r.materi_url,
    pendaftaran_dibuka: Number(r.pendaftaran_dibuka) === 1,
  }
}

// ---------- publik ----------

/** Katalog publik: hanya terbit, terbaru dulu (tanpa tanggal di akhir), maks. 1000. */
export async function getActivitiesCatalog(): Promise<Result<{ items: PublicActivity[] }, GuardFailCode>> {
  try {
    const rows = await db.select<PublicRow>(
      `SELECT ${PUBLIC_COLUMNS} FROM activities a WHERE a.terbit = 1
        ORDER BY a.tanggal IS NULL, a.tanggal DESC, a.id DESC LIMIT ${PUBLIC_ACTIVITY_LIMIT}`,
    )
    return ok({ items: rows.map(toPublic) })
  } catch (err) {
    return failFrom('getActivitiesCatalog', err)
  }
}

/** Katalog publik difilter jenis (cocok persis, mis. 'Conference' / 'Webinar' / 'Kegiatan'). */
export async function getActivitiesByType(jenis: string): Promise<Result<{ items: PublicActivity[] }, GuardFailCode>> {
  try {
    const j = reqText(jenis, 'jenis', 50)
    const rows = await db.select<PublicRow>(
      `SELECT ${PUBLIC_COLUMNS} FROM activities a WHERE a.terbit = 1 AND a.jenis = ?
        ORDER BY a.tanggal IS NULL, a.tanggal DESC, a.id DESC LIMIT ${PUBLIC_ACTIVITY_LIMIT}`,
      [j],
    )
    return ok({ items: rows.map(toPublic) })
  } catch (err) {
    return failFrom('getActivitiesByType', err)
  }
}

/** Detail publik; tidak terbit = not_found. */
export async function getPublicActivity(id: number | string): Promise<Result<{ item: PublicActivity }, GuardFailCode | 'not_found'>> {
  const rowId = parseRowId(id)
  if (rowId === null) return fail('not_found')
  try {
    const rows = await db.select<PublicRow>(`SELECT ${PUBLIC_COLUMNS} FROM activities a WHERE a.id = ? AND a.terbit = 1`, [rowId])
    return rows[0] ? ok({ item: toPublic(rows[0]) }) : fail('not_found')
  } catch (err) {
    return failFrom('getPublicActivity', err)
  }
}

// ---------- admin ----------

export type ActivityInput = {
  jenis?: string
  tanggal?: string | null
  tanggal_selesai?: string | null
  waktu?: string | null
  tema?: string
  penyaji?: string | null
  institusi?: string | null
  lokasi?: string | null
  deskripsi?: string | null
  youtube_url?: string | null
  materi_url?: string | null
  pendaftaran_dibuka?: boolean
  terbit?: boolean
}

type FieldSpec = { col: keyof ActivityInput; parse: (v: unknown) => SqlValue }

const FIELDS: FieldSpec[] = [
  { col: 'jenis', parse: (v) => reqText(v, 'jenis', 50) },
  { col: 'tanggal', parse: (v) => optDate(v, 'tanggal') },
  { col: 'tanggal_selesai', parse: (v) => optDate(v, 'tanggal_selesai') },
  { col: 'waktu', parse: (v) => optText(v, 'waktu', 40) },
  { col: 'tema', parse: (v) => reqText(v, 'tema', 300) },
  { col: 'penyaji', parse: (v) => optText(v, 'penyaji', 200) },
  { col: 'institusi', parse: (v) => optText(v, 'institusi', 200) },
  { col: 'lokasi', parse: (v) => optText(v, 'lokasi', 300) },
  { col: 'deskripsi', parse: (v) => optMultiline(v, 'deskripsi', 5000) },
  { col: 'youtube_url', parse: (v) => optHttpUrl(v, 'youtube_url') },
  { col: 'materi_url', parse: (v) => optHttpUrl(v, 'materi_url') },
  { col: 'pendaftaran_dibuka', parse: (v) => (reqBool(v, 'pendaftaran_dibuka') ? 1 : 0) },
  { col: 'terbit', parse: (v) => (reqBool(v, 'terbit') ? 1 : 0) },
]

function parseFields(input: ActivityInput, requireAll: boolean): Map<string, SqlValue> {
  const out = new Map<string, SqlValue>()
  for (const f of FIELDS) {
    const v = input[f.col]
    if (v === undefined) {
      if (requireAll && f.col === 'tema') throw new InvalidInput('tema')
      continue
    }
    out.set(f.col, f.parse(v))
  }
  return out
}

function checkDateOrder(tanggal: SqlValue | undefined, selesai: SqlValue | undefined): void {
  if (typeof tanggal === 'string' && typeof selesai === 'string' && selesai < tanggal) {
    throw new InvalidInput('tanggal_selesai')
  }
}

export type ActivityListFilter = {
  jenis?: string
  terbit?: boolean
  /** Tanggal mulai >= dari (YYYY-MM-DD). */
  dari?: string
  /** Tanggal mulai <= sampai (YYYY-MM-DD). */
  sampai?: string
  /** Cari di tema/penyaji/institusi/lokasi. */
  q?: string
  page?: number
  pageSize?: number
}

export async function listActivitiesAdmin(filter: ActivityListFilter = {}): Promise<Result<Page<AdminActivity>, GuardFailCode>> {
  try {
    const where: string[] = []
    const params: SqlValue[] = []
    if (filter.jenis !== undefined) {
      where.push('a.jenis = ?')
      params.push(reqText(filter.jenis, 'jenis', 50))
    }
    if (filter.terbit !== undefined) {
      where.push('a.terbit = ?')
      params.push(reqBool(filter.terbit, 'terbit') ? 1 : 0)
    }
    if (filter.dari !== undefined) {
      if (!isValidDate(filter.dari)) throw new InvalidInput('dari')
      where.push('a.tanggal >= ?')
      params.push(filter.dari)
    }
    if (filter.sampai !== undefined) {
      if (!isValidDate(filter.sampai)) throw new InvalidInput('sampai')
      where.push('a.tanggal <= ?')
      params.push(filter.sampai)
    }
    const q = typeof filter.q === 'string' ? cleanText(filter.q).slice(0, 100) : ''
    if (q) {
      const like = `%${escapeLike(q)}%`
      where.push('(a.tema LIKE ? OR a.penyaji LIKE ? OR a.institusi LIKE ? OR a.lokasi LIKE ?)')
      params.push(like, like, like, like)
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''
    const { page, pageSize, offset } = clampPage(filter.page, filter.pageSize)
    const [countRow] = await db.select<{ n: number }>(`SELECT COUNT(*) AS n FROM activities a ${whereSql}`, params)
    const rows = await db.select<PublicRow & { terbit: number; jumlah_peserta: number; created_at: Date; updated_at: Date }>(
      `SELECT ${PUBLIC_COLUMNS}, a.terbit, a.created_at, a.updated_at,
              (SELECT COUNT(*) FROM activity_participants p WHERE p.kegiatan_id = a.id) AS jumlah_peserta
         FROM activities a ${whereSql}
        ORDER BY a.tanggal IS NULL, a.tanggal DESC, a.id DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    )
    return ok({
      items: rows.map((r) => ({
        ...toPublic(r),
        terbit: Number(r.terbit) === 1,
        jumlah_peserta: Number(r.jumlah_peserta),
        created_at: r.created_at,
        updated_at: r.updated_at,
      })),
      total: Number(countRow?.n ?? 0),
      page,
      pageSize,
    })
  } catch (err) {
    return failFrom('listActivitiesAdmin', err)
  }
}

export async function getActivityAdmin(id: number | string): Promise<Result<{ item: AdminActivity }, GuardFailCode | 'not_found'>> {
  const rowId = parseRowId(id)
  if (rowId === null) return fail('not_found')
  try {
    const res = await db.select<PublicRow & { terbit: number; jumlah_peserta: number; created_at: Date; updated_at: Date }>(
      `SELECT ${PUBLIC_COLUMNS}, a.terbit, a.created_at, a.updated_at,
              (SELECT COUNT(*) FROM activity_participants p WHERE p.kegiatan_id = a.id) AS jumlah_peserta
         FROM activities a WHERE a.id = ?`,
      [rowId],
    )
    const r = res[0]
    if (!r) return fail('not_found')
    return ok({
      item: { ...toPublic(r), terbit: Number(r.terbit) === 1, jumlah_peserta: Number(r.jumlah_peserta), created_at: r.created_at, updated_at: r.updated_at },
    })
  } catch (err) {
    return failFrom('getActivityAdmin', err)
  }
}

export async function createActivity(input: ActivityInput, actor: Actor): Promise<Result<{ id: number }, GuardFailCode>> {
  try {
    const fields = parseFields(input, true)
    checkDateOrder(fields.get('tanggal'), fields.get('tanggal_selesai'))
    const cols = [...fields.keys()]
    const vals = [...fields.values()]
    return await tx(async (t) => {
      const res = await t.run(
        `INSERT INTO activities (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`,
        vals,
      )
      await writeAudit(t, actor, { aksi: 'activity.create', entitas: 'activities', entitasId: res.insertId })
      return ok({ id: res.insertId })
    })
  } catch (err) {
    return failFrom('createActivity', err)
  }
}

export async function updateActivity(
  id: number | string,
  input: ActivityInput,
  actor: Actor,
): Promise<Result<Record<never, never>, GuardFailCode | 'not_found'>> {
  const rowId = parseRowId(id)
  if (rowId === null) return fail('not_found')
  try {
    const fields = parseFields(input, false)
    if (fields.size === 0) return ok({})
    return await tx(async (t) => {
      const cur = await t.select<{ tanggal: string | null; tanggal_selesai: string | null }>(
        'SELECT tanggal, tanggal_selesai FROM activities WHERE id = ? FOR UPDATE',
        [rowId],
      )
      if (!cur[0]) return fail('not_found')
      checkDateOrder(
        fields.has('tanggal') ? fields.get('tanggal') : cur[0].tanggal,
        fields.has('tanggal_selesai') ? fields.get('tanggal_selesai') : cur[0].tanggal_selesai,
      )
      // Nama kolom berasal dari daftar FIELDS tetap (bukan dari input), nilai lewat parameter.
      const sets = [...fields.keys()].map((c) => `${c} = ?`).join(', ')
      await t.run(`UPDATE activities SET ${sets}, updated_at = UTC_TIMESTAMP() WHERE id = ?`, [...fields.values(), rowId])
      await writeAudit(t, actor, {
        aksi: 'activity.update',
        entitas: 'activities',
        entitasId: rowId,
        detail: `field: ${[...fields.keys()].join(', ')}`,
      })
      return ok({})
    })
  } catch (err) {
    return failFrom('updateActivity', err)
  }
}

/**
 * Hapus kegiatan. Ditolak ('conflict', field 'peserta' / 'invoice') bila masih ada peserta atau invoice terkait
 * (dicek dalam transaksi dengan baris kegiatan dikunci; FK RESTRICT sebagai lapis kedua). Sarankan terbit = false.
 */
export async function deleteActivity(
  id: number | string,
  actor: Actor,
): Promise<Result<Record<never, never>, GuardFailCode | 'not_found'>> {
  const rowId = parseRowId(id)
  if (rowId === null) return fail('not_found')
  try {
    return await tx(async (t) => {
      const cur = await t.select<{ id: number }>('SELECT id FROM activities WHERE id = ? FOR UPDATE', [rowId])
      if (!cur[0]) return fail('not_found')
      const [refs] = await t.select<{ peserta: number | string; invoice: number | string }>(
        `SELECT (SELECT COUNT(*) FROM activity_participants p WHERE p.kegiatan_id = ?) AS peserta,
                (SELECT COUNT(*) FROM invoices i JOIN activity_participants p ON p.id = i.peserta_id WHERE p.kegiatan_id = ?) AS invoice`,
        [rowId, rowId],
      )
      if (Number(refs?.invoice ?? 0) > 0) return fail('conflict', 'invoice')
      if (Number(refs?.peserta ?? 0) > 0) return fail('conflict', 'peserta')
      const res = await t.run('DELETE FROM activities WHERE id = ?', [rowId])
      if (res.affectedRows === 0) return fail('not_found')
      await writeAudit(t, actor, { aksi: 'activity.delete', entitas: 'activities', entitasId: rowId })
      return ok({})
    })
  } catch (err) {
    return failFrom('deleteActivity', err)
  }
}

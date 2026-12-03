import 'server-only'
import { db, DbError, tx, type Db, type SqlValue } from './db.ts'
import { writeAudit, type Actor } from './audit.ts'
import { failFrom, type GuardFailCode } from './guard.ts'
import {
  cleanText,
  escapeLike,
  InvalidInput,
  oneOf,
  optHttpUrl,
  optMultiline,
  optText,
  parseRowId,
  reqDate,
  reqText,
  SLUG_RE,
  slugify,
} from './normalize.ts'
import { clampPage, fail, ok, type Page, type Result } from './result.ts'
import { todayWIB } from './rules.ts'
import { NEWS_STATUSES, type NewsStatus } from './content-constants.ts'

/** Berita (GET /api/public/news, /news/{slug}) + CRUD admin. isi = teks biasa, bukan HTML. */

export const PUBLIC_NEWS_LIMIT = 500
export { NEWS_STATUSES, type NewsStatus }

export type PublicNews = {
  slug: string
  judul: string
  ringkasan: string | null
  tanggal: string
  penulis: string | null
  gambar_url: string | null
}
export type PublicNewsDetail = PublicNews & { isi: string | null }
export type AdminNews = PublicNewsDetail & { id: number; status: NewsStatus; created_at: Date; updated_at: Date }

const PUBLIC_COLUMNS = 'slug, judul, ringkasan, tanggal, penulis, gambar_url'

function toPublic(r: PublicNews): PublicNews {
  return { slug: r.slug, judul: r.judul, ringkasan: r.ringkasan, tanggal: r.tanggal, penulis: r.penulis, gambar_url: r.gambar_url }
}

// ---------- publik ----------

export async function getPublicNews(): Promise<Result<{ items: PublicNews[] }, GuardFailCode>> {
  try {
    const rows = await db.select<PublicNews>(
      `SELECT ${PUBLIC_COLUMNS} FROM news WHERE status = 'Terbit' ORDER BY tanggal DESC, id DESC LIMIT ${PUBLIC_NEWS_LIMIT}`,
    )
    return ok({ items: rows.map(toPublic) })
  } catch (err) {
    return failFrom('getPublicNews', err)
  }
}

/** Detail publik by slug; slug divalidasi sebelum query; Draft = not_found. */
export async function getPublicNewsBySlug(slug: string): Promise<Result<{ item: PublicNewsDetail }, GuardFailCode | 'not_found'>> {
  if (typeof slug !== 'string' || !SLUG_RE.test(slug)) return fail('not_found')
  try {
    const rows = await db.select<PublicNewsDetail>(
      `SELECT ${PUBLIC_COLUMNS}, isi FROM news WHERE slug = ? AND status = 'Terbit'`,
      [slug],
    )
    const r = rows[0]
    return r ? ok({ item: { ...toPublic(r), isi: r.isi } }) : fail('not_found')
  } catch (err) {
    return failFrom('getPublicNewsBySlug', err)
  }
}

// ---------- slug ----------

const SLUG_BASE_MAX = 110 // sisakan ruang untuk akhiran "-NNN" (maks. 120)

/** Slug unik dari judul: dasar slugify(judul); bila terpakai, tambah -2, -3, ... */
export async function uniqueSlug(d: Db, judul: string, excludeId: number | null = null): Promise<string> {
  const base = slugify(judul, SLUG_BASE_MAX) || 'berita'
  const rows = await d.select<{ slug: string }>(
    `SELECT slug FROM news WHERE (slug = ? OR slug LIKE ?)${excludeId ? ' AND id <> ?' : ''}`,
    excludeId ? [base, `${escapeLike(base)}-%`, excludeId] : [base, `${escapeLike(base)}-%`],
  )
  const taken = new Set(rows.map((r) => r.slug))
  if (!taken.has(base)) return base
  for (let n = 2; ; n++) {
    const candidate = `${base}-${n}`
    if (!taken.has(candidate)) return candidate
  }
}

// ---------- admin ----------

export type NewsInput = Partial<{
  slug: string
  judul: string
  ringkasan: string | null
  isi: string | null
  tanggal: string
  penulis: string | null
  gambar_url: string | null
  status: NewsStatus
}>

const PARSERS: Record<Exclude<keyof NewsInput, 'slug'>, (v: unknown) => SqlValue> = {
  judul: (v) => reqText(v, 'judul', 200),
  ringkasan: (v) => optText(v, 'ringkasan', 500),
  isi: (v) => optMultiline(v, 'isi', 20000),
  tanggal: (v) => reqDate(v, 'tanggal'),
  penulis: (v) => optText(v, 'penulis', 200),
  gambar_url: (v) => optHttpUrl(v, 'gambar_url'),
  status: (v) => oneOf(v, 'status', NEWS_STATUSES),
}

function parse(input: NewsInput): Map<string, SqlValue> {
  const out = new Map<string, SqlValue>()
  for (const key of Object.keys(PARSERS) as (keyof typeof PARSERS)[]) {
    if (input[key] !== undefined) out.set(key, PARSERS[key](input[key]))
  }
  if (input.slug !== undefined) {
    if (typeof input.slug !== 'string' || !SLUG_RE.test(input.slug)) throw new InvalidInput('slug')
    out.set('slug', input.slug)
  }
  return out
}

const ADMIN_COLUMNS = 'id, slug, judul, ringkasan, isi, tanggal, penulis, gambar_url, status, created_at, updated_at'

export async function listNewsAdmin(
  filter: { status?: NewsStatus; q?: string; page?: number; pageSize?: number } = {},
): Promise<Result<Page<AdminNews>, GuardFailCode>> {
  try {
    const params: SqlValue[] = []
    const where: string[] = []
    if (filter.status !== undefined) {
      where.push('status = ?')
      params.push(oneOf(filter.status, 'status', NEWS_STATUSES))
    }
    const q = typeof filter.q === 'string' ? cleanText(filter.q).slice(0, 100) : ''
    if (q) {
      const like = `%${escapeLike(q)}%`
      where.push('(judul LIKE ? OR slug LIKE ? OR penulis LIKE ?)')
      params.push(like, like, like)
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''
    const { page, pageSize, offset } = clampPage(filter.page, filter.pageSize)
    const [countRow] = await db.select<{ n: number }>(`SELECT COUNT(*) AS n FROM news ${whereSql}`, params)
    const rows = await db.select<AdminNews>(
      `SELECT ${ADMIN_COLUMNS} FROM news ${whereSql} ORDER BY tanggal DESC, id DESC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    )
    return ok({ items: rows.map((r) => ({ ...r, id: Number(r.id) })), total: Number(countRow?.n ?? 0), page, pageSize })
  } catch (err) {
    return failFrom('listNewsAdmin', err)
  }
}

export async function getNewsAdmin(id: number | string): Promise<Result<{ item: AdminNews }, GuardFailCode | 'not_found'>> {
  const rowId = parseRowId(id)
  if (rowId === null) return fail('not_found')
  try {
    const rows = await db.select<AdminNews>(`SELECT ${ADMIN_COLUMNS} FROM news WHERE id = ?`, [rowId])
    return rows[0] ? ok({ item: { ...rows[0], id: Number(rows[0].id) } }) : fail('not_found')
  } catch (err) {
    return failFrom('getNewsAdmin', err)
  }
}

/** Buat berita. Slug otomatis dari judul bila tidak diberikan (unik; dicoba ulang bila balapan). */
export async function createNews(input: NewsInput, actor: Actor): Promise<Result<{ id: number; slug: string }, GuardFailCode>> {
  try {
    const fields = parse(input)
    if (!fields.has('judul')) throw new InvalidInput('judul')
    if (!fields.has('tanggal')) fields.set('tanggal', todayWIB())
    const explicitSlug = fields.has('slug')
    for (let attempt = 1; ; attempt++) {
      try {
        return await tx(async (t) => {
          const slug = explicitSlug ? String(fields.get('slug')) : await uniqueSlug(t, String(fields.get('judul')))
          fields.set('slug', slug)
          const cols = [...fields.keys()]
          const res = await t.run(`INSERT INTO news (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')})`, [
            ...fields.values(),
          ])
          await writeAudit(t, actor, { aksi: 'news.create', entitas: 'news', entitasId: res.insertId, detail: slug })
          return ok({ id: res.insertId, slug })
        })
      } catch (err) {
        if (!explicitSlug && attempt < 3 && err instanceof DbError && err.code === 'duplicate') continue
        throw err
      }
    }
  } catch (err) {
    return failFrom('createNews', err)
  }
}

/** Ubah berita. Slug TIDAK berubah otomatis saat judul berubah (URL stabil); ubah hanya bila `slug` diberikan. */
export async function updateNews(
  id: number | string,
  input: NewsInput,
  actor: Actor,
): Promise<Result<Record<never, never>, GuardFailCode | 'not_found'>> {
  const rowId = parseRowId(id)
  if (rowId === null) return fail('not_found')
  try {
    const fields = parse(input)
    if (fields.size === 0) return ok({})
    return await tx(async (t) => {
      const sets = [...fields.keys()].map((c) => `${c} = ?`).join(', ')
      const res = await t.run(`UPDATE news SET ${sets}, updated_at = UTC_TIMESTAMP() WHERE id = ?`, [...fields.values(), rowId])
      if (res.affectedRows === 0) return fail('not_found')
      await writeAudit(t, actor, { aksi: 'news.update', entitas: 'news', entitasId: rowId, detail: `field: ${[...fields.keys()].join(', ')}` })
      return ok({})
    })
  } catch (err) {
    return failFrom('updateNews', err)
  }
}

export async function deleteNews(id: number | string, actor: Actor): Promise<Result<Record<never, never>, GuardFailCode | 'not_found'>> {
  const rowId = parseRowId(id)
  if (rowId === null) return fail('not_found')
  try {
    return await tx(async (t) => {
      const res = await t.run('DELETE FROM news WHERE id = ?', [rowId])
      if (res.affectedRows === 0) return fail('not_found')
      await writeAudit(t, actor, { aksi: 'news.delete', entitas: 'news', entitasId: rowId })
      return ok({})
    })
  } catch (err) {
    return failFrom('deleteNews', err)
  }
}

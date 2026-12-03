import 'server-only'
import { db, DbError, tx } from './db.ts'
import { writeAudit, type Actor } from './audit.ts'
import { failFrom, type GuardFailCode } from './guard.ts'
import { cleanText, escapeLike, InvalidInput, oneOf, optText, parseRowId, reqEmail, reqText } from './normalize.ts'
import { clampPage, fail, ok, type Page, type Result } from './result.ts'
import { ATTENDANCE_STATUSES, type AttendanceStatus } from './content-constants.ts'

/**
 * Pendaftaran peserta kegiatan (POST /api/public/activities/{id}/register) dan pengelolaan peserta (admin, R8).
 * Data peserta PRIVAT: tidak pernah ada di API publik.
 */

export type ParticipantInput = {
  nama: unknown
  email: unknown
  institusi?: unknown
  persetujuan_privasi: unknown
}

export type NormalizedParticipant = { nama: string; email: string; institusi: string | null }

export function normalizeParticipant(input: ParticipantInput): NormalizedParticipant {
  if (input.persetujuan_privasi !== true) throw new InvalidInput('persetujuan_privasi')
  return {
    nama: reqText(input.nama, 'nama', 200, 2),
    email: reqEmail(input.email),
    institusi: optText(input.institusi, 'institusi', 200, 2),
  }
}

export type RegisterForActivityFail = GuardFailCode | 'not_found' | 'closed'

/**
 * Kegiatan harus ada, terbit, dan pendaftaran_dibuka. Duplikat (kegiatan, email) -> { ok: true, duplicate: true }
 * tanpa baris kedua (UNIQUE kegiatan_id+email). persetujuan_privasi_at disimpan.
 */
export async function registerForActivity(
  kegiatanId: number | string,
  input: ParticipantInput,
): Promise<Result<{ duplicate: boolean }, RegisterForActivityFail>> {
  const id = parseRowId(kegiatanId)
  if (id === null) return fail('not_found')
  try {
    const data = normalizeParticipant(input)
    const acts = await db.select<{ terbit: number; pendaftaran_dibuka: number }>(
      'SELECT terbit, pendaftaran_dibuka FROM activities WHERE id = ?',
      [id],
    )
    const act = acts[0]
    if (!act) return fail('not_found')
    if (Number(act.terbit) !== 1 || Number(act.pendaftaran_dibuka) !== 1) return fail('closed')
    await db.run(
      `INSERT INTO activity_participants (kegiatan_id, nama, email, institusi, status_kehadiran, persetujuan_privasi_at)
       VALUES (?, ?, ?, ?, 'Terdaftar', UTC_TIMESTAMP())`,
      [id, data.nama, data.email, data.institusi],
    )
    return ok({ duplicate: false })
  } catch (err) {
    if (err instanceof DbError && err.code === 'duplicate') return ok({ duplicate: true })
    // Kegiatan terhapus di antara SELECT dan INSERT.
    if (err instanceof DbError && err.code === 'reference') return fail('not_found')
    return failFrom('registerForActivity', err)
  }
}

// ---------- admin (R8) ----------

export { ATTENDANCE_STATUSES, type AttendanceStatus }

export type Participant = {
  id: number
  kegiatan_id: number
  nama: string
  email: string
  institusi: string | null
  status_kehadiran: AttendanceStatus
  persetujuan_privasi_at: Date
  created_at: Date
  /** Jumlah invoice yang merujuk peserta ini (peserta berinvoice tidak bisa dihapus). */
  jumlah_invoice: number
}

/** WHERE bersama daftar & ekspor peserta (LIKE di-escape, nilai lewat parameter). */
function participantWhere(id: number, q: unknown): { whereSql: string; params: (string | number)[] } {
  const params: (string | number)[] = [id]
  let whereSql = 'WHERE p.kegiatan_id = ?'
  const s = typeof q === 'string' ? cleanText(q).slice(0, 100) : ''
  if (s) {
    const like = `%${escapeLike(s)}%`
    whereSql += ' AND (p.nama LIKE ? OR p.email LIKE ? OR p.institusi LIKE ?)'
    params.push(like, like, like)
  }
  return { whereSql, params }
}

export async function listParticipants(
  kegiatanId: number | string,
  filter: { q?: string; status?: AttendanceStatus; page?: number; pageSize?: number } = {},
): Promise<Result<Page<Participant>, GuardFailCode | 'not_found'>> {
  const id = parseRowId(kegiatanId)
  if (id === null) return fail('not_found')
  try {
    const { whereSql: base, params } = participantWhere(id, filter.q)
    let whereSql = base
    if (filter.status !== undefined) {
      whereSql += ' AND p.status_kehadiran = ?'
      params.push(oneOf(filter.status, 'status_kehadiran', ATTENDANCE_STATUSES))
    }
    const { page, pageSize, offset } = clampPage(filter.page, filter.pageSize)
    const [countRow] = await db.select<{ n: number }>(`SELECT COUNT(*) AS n FROM activity_participants p ${whereSql}`, params)
    const rows = await db.select<Participant>(
      `SELECT p.id, p.kegiatan_id, p.nama, p.email, p.institusi, p.status_kehadiran, p.persetujuan_privasi_at, p.created_at,
              (SELECT COUNT(*) FROM invoices i WHERE i.peserta_id = p.id) AS jumlah_invoice
         FROM activity_participants p ${whereSql}
        ORDER BY p.created_at ASC, p.id ASC LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    )
    return ok({
      items: rows.map((r) => ({ ...r, id: Number(r.id), kegiatan_id: Number(r.kegiatan_id), jumlah_invoice: Number(r.jumlah_invoice) })),
      total: Number(countRow?.n ?? 0),
      page,
      pageSize,
    })
  } catch (err) {
    return failFrom('listParticipants', err)
  }
}

export const PARTICIPANT_EXPORT_LIMIT = 10_000

export type ParticipantExportRow = {
  nama: string
  email: string
  institusi: string | null
  status_kehadiran: AttendanceStatus
  created_at: Date
}

/**
 * Ekspor CSV peserta satu kegiatan (admin). Email ikut karena dibutuhkan panitia (kehadiran/sertifikat);
 * data tetap privat (hanya lewat /api/admin, sesi wajib). Maks. 10.000 baris. Dicatat di audit_log (jumlah baris saja).
 */
export async function exportParticipants(
  kegiatanId: number | string,
  filter: { q?: string },
  actor: Actor,
): Promise<Result<{ items: ParticipantExportRow[]; truncated: boolean }, GuardFailCode | 'not_found'>> {
  const id = parseRowId(kegiatanId)
  if (id === null) return fail('not_found')
  try {
    const act = await db.select<{ id: number }>('SELECT id FROM activities WHERE id = ?', [id])
    if (!act[0]) return fail('not_found')
    const { whereSql, params } = participantWhere(id, filter.q)
    const rows = await db.select<ParticipantExportRow>(
      `SELECT p.nama, p.email, p.institusi, p.status_kehadiran, p.created_at FROM activity_participants p ${whereSql}
        ORDER BY p.created_at ASC, p.id ASC LIMIT ?`,
      [...params, PARTICIPANT_EXPORT_LIMIT + 1],
    )
    const truncated = rows.length > PARTICIPANT_EXPORT_LIMIT
    const items = rows.slice(0, PARTICIPANT_EXPORT_LIMIT)
    await writeAudit(db, actor, { aksi: 'participant.export', entitas: 'activities', entitasId: id, detail: `csv ${items.length} baris` })
    return ok({ items, truncated })
  } catch (err) {
    return failFrom('exportParticipants', err)
  }
}

export type ParticipantBrief = { id: number; nama: string; kegiatan_id: number; tema: string }

/** Ringkas peserta (untuk tautan invoice); tanpa email. */
export async function getParticipantBrief(id: number | string): Promise<Result<{ item: ParticipantBrief }, GuardFailCode | 'not_found'>> {
  const rowId = parseRowId(id)
  if (rowId === null) return fail('not_found')
  try {
    const rows = await db.select<ParticipantBrief>(
      `SELECT p.id, p.nama, p.kegiatan_id, a.tema FROM activity_participants p JOIN activities a ON a.id = p.kegiatan_id WHERE p.id = ?`,
      [rowId],
    )
    const r = rows[0]
    return r ? ok({ item: { ...r, id: Number(r.id), kegiatan_id: Number(r.kegiatan_id) } }) : fail('not_found')
  } catch (err) {
    return failFrom('getParticipantBrief', err)
  }
}

export async function setAttendance(
  participantId: number | string,
  status: AttendanceStatus,
  actor: Actor,
): Promise<Result<Record<never, never>, GuardFailCode | 'not_found'>> {
  const id = parseRowId(participantId)
  if (id === null) return fail('not_found')
  try {
    const next = oneOf(status, 'status_kehadiran', ATTENDANCE_STATUSES)
    return await tx(async (t) => {
      const res = await t.run(
        'UPDATE activity_participants SET status_kehadiran = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?',
        [next, id],
      )
      if (res.affectedRows === 0) return fail('not_found')
      await writeAudit(t, actor, { aksi: 'participant.attendance', entitas: 'activity_participants', entitasId: id, detail: next })
      return ok({})
    })
  } catch (err) {
    return failFrom('setAttendance', err)
  }
}

/** Hapus peserta; ditolak (conflict) bila sudah ada invoice terkait. */
export async function deleteParticipant(
  participantId: number | string,
  actor: Actor,
): Promise<Result<Record<never, never>, GuardFailCode | 'not_found'>> {
  const id = parseRowId(participantId)
  if (id === null) return fail('not_found')
  try {
    return await tx(async (t) => {
      const cur = await t.select<{ id: number }>('SELECT id FROM activity_participants WHERE id = ? FOR UPDATE', [id])
      if (!cur[0]) return fail('not_found')
      const [inv] = await t.select<{ n: number | string }>('SELECT COUNT(*) AS n FROM invoices WHERE peserta_id = ?', [id])
      if (Number(inv?.n ?? 0) > 0) return fail('conflict', 'invoice')
      const res = await t.run('DELETE FROM activity_participants WHERE id = ?', [id])
      if (res.affectedRows === 0) return fail('not_found')
      await writeAudit(t, actor, { aksi: 'participant.delete', entitas: 'activity_participants', entitasId: id })
      return ok({})
    })
  } catch (err) {
    return failFrom('deleteParticipant', err)
  }
}

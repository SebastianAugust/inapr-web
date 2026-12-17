import 'server-only'
import { db, DbError, tx, type SqlValue } from './db.ts'
import { writeAudit, type Actor } from './audit.ts'
import { Abort, failFrom, type GuardFailCode } from './guard.ts'
import { generateDynamicMemberId } from './id_generator.ts'
import {
  cleanText,
  escapeLike,
  InvalidInput,
  oneOf,
  optHttpUrl,
  optMultiline,
  parseRowId,
  reqEmail,
  reqInt,
  reqText,
} from './normalize.ts'
import { clampPage, fail, ok, type Page, type Result } from './result.ts'
import { currentYearWIB } from './rules.ts'

/**
 * Pendaftaran anggota (publik) dan verifikasi pengurus (BR-08).
 * Email duplikat -> { ok: true, duplicate: true } tanpa insert; API tetap menjawab sukses generik
 * (tidak membocorkan keberadaan email; duplikat ditangani pengurus).
 */

export type RegistrationInput = {
  nama: unknown
  email: unknown
  institusi: unknown
  tahun_daftar: unknown
  bukti_bayar?: unknown
  /** R16: id unggahan (POST /api/public/uploads) yang ditautkan ke pendaftaran ini. */
  bukti_bayar_id?: unknown
  persetujuan_privasi: unknown
}

export type NormalizedRegistration = {
  nama: string
  email: string
  institusi: string
  tahun_daftar: number
  bukti_bayar: string | null
  bukti_bayar_id: string | null
}

/** Normalisasi + validasi sesuai KONTRAK-DATA (melempar InvalidInput). Murni kecuali tanggal sekarang. */
export function normalizeRegistration(input: RegistrationInput, now: Date = new Date()): NormalizedRegistration {
  if (input.persetujuan_privasi !== true) throw new InvalidInput('persetujuan_privasi')
  const year = currentYearWIB(now)
  return {
    nama: reqText(input.nama, 'nama', 200, 2),
    email: reqEmail(input.email),
    institusi: reqText(input.institusi, 'institusi', 200, 2),
    tahun_daftar: reqInt(input.tahun_daftar, 'tahun_daftar', year, year + 1),
    bukti_bayar: optHttpUrl(input.bukti_bayar, 'bukti_bayar', 2000),
    bukti_bayar_id: optUploadId(input.bukti_bayar_id),
  }
}

function optUploadId(v: unknown): string | null {
  if (v === undefined || v === null || v === '') return null
  if (typeof v !== 'string' || !/^[0-9a-f]{32}$/.test(v)) throw new InvalidInput('bukti_bayar_id')
  return v
}

export type SubmitFailCode = GuardFailCode | 'invalid_upload'

/**
 * Satu transaksi: member Pending + registrations Pending (+ R16: tautkan unggahan bukti bayar).
 * Unggahan diperiksa SEBELUM cek email duplikat (FOR UPDATE: harus `temp`, < 24 jam, belum tertaut), agar jawaban
 * untuk id tidak valid sama untuk email baru maupun lama (tidak membuka jalan menebak email terdaftar).
 * Email duplikat -> unggahan TIDAK ditautkan; barisnya dihapus (berkas disapu uploads:purge sebagai berkas yatim).
 */
export async function submitRegistration(
  input: RegistrationInput,
): Promise<Result<{ duplicate: boolean }, SubmitFailCode>> {
  try {
    const data = normalizeRegistration(input)
    return await tx(async (t) => {
      if (data.bukti_bayar_id) {
        const up = await t.select<{ id: string }>(
          `SELECT id FROM uploads WHERE id = ? AND status = 'temp' AND registration_id IS NULL
              AND created_at >= UTC_TIMESTAMP() - INTERVAL 24 HOUR FOR UPDATE`,
          [data.bukti_bayar_id],
        )
        if (up.length === 0) throw new Abort('invalid_upload')
      }
      const existing = await t.select<{ id: number }>('SELECT id FROM members WHERE email = ? LIMIT 1', [data.email])
      if (existing.length > 0) {
        // Unggahan tetap "terpakai" (barisnya dihapus; berkasnya disapu uploads:purge) agar memakai ulang id yang sama
        // menghasilkan jawaban yang sama untuk email baru maupun lama (tidak bisa dipakai menebak email terdaftar).
        if (data.bukti_bayar_id) await t.run("DELETE FROM uploads WHERE id = ? AND status = 'temp'", [data.bukti_bayar_id])
        return ok({ duplicate: true })
      }
      const m = await t.run(
        `INSERT INTO members (member_id, nama, email, institusi, tahun_daftar, status, tampil_di_publik)
         VALUES (NULL, ?, ?, ?, ?, 'Pending', 0)`,
        [data.nama, data.email, data.institusi, data.tahun_daftar],
      )
      const reg = await t.run(
        `INSERT INTO registrations (anggota_id, status, bukti_bayar, persetujuan_privasi_at)
         VALUES (?, 'Pending', ?, UTC_TIMESTAMP())`,
        [m.insertId, data.bukti_bayar],
      )
      if (data.bukti_bayar_id) {
        const linked = await t.run(
          `UPDATE uploads SET status = 'linked', registration_id = ?, linked_at = UTC_TIMESTAMP()
            WHERE id = ? AND status = 'temp' AND registration_id IS NULL`,
          [reg.insertId, data.bukti_bayar_id],
        )
        if (linked.affectedRows !== 1) throw new Abort('invalid_upload')
      }
      return ok({ duplicate: false })
    })
  } catch (err) {
    if (err instanceof Abort && err.code === 'invalid_upload') return fail('invalid_upload')
    // Balapan dua permintaan dengan email sama: UNIQUE menolak yang kedua -> tetap satu baris.
    if (err instanceof DbError && err.code === 'duplicate') return ok({ duplicate: true })
    return failFrom('submitRegistration', err)
  }
}

export type VerifyAction = 'Approved' | 'Rejected'
export type VerifyFailCode = GuardFailCode | 'not_found' | 'not_pending'

/** Penerima notifikasi (untuk lib/mailer.ts). HANYA dipakai di server; jangan dikirim ke klien. */
export type VerifyRecipient = { nama: string; email: string | null }

/**
 * Verifikasi pendaftaran dalam SATU transaksi:
 * kunci baris registrasi + anggota, status harus Pending (cegah persetujuan ganda),
 * Approved -> terbitkan Member ID (generator di transaksi yang sama; dipakai ulang bila anggota sudah punya),
 * aktifkan anggota dan tampil_di_publik = 1. Rejected -> anggota Rejected, tidak tampil; alasan WAJIB 1–500 (R7).
 * audit_log dicatat (tanpa alasan/nama/email).
 */
export async function verifyRegistration(
  registrationId: number | string,
  action: VerifyAction,
  actor: Actor & { adminId: number },
  alasanPenolakan?: string | null,
): Promise<Result<{ status: VerifyAction; member_id: string | null; penerima: VerifyRecipient }, VerifyFailCode>> {
  const regId = parseRowId(registrationId)
  if (regId === null) return fail('not_found')
  try {
    const act = oneOf(action, 'action', ['Approved', 'Rejected'] as const)
    let alasan: string | null = null
    if (act === 'Rejected') {
      alasan = optMultiline(alasanPenolakan, 'alasan_penolakan', 500)
      if (alasan === null) throw new InvalidInput('alasan_penolakan')
    }

    return await tx(async (t) => {
      const rows = await t.select<{
        status: string
        anggota_id: number
        tahun_daftar: number | null
        member_id: string | null
        nama: string
        email: string | null
      }>(
        `SELECT r.status, r.anggota_id, m.tahun_daftar, m.member_id, m.nama, m.email
           FROM registrations r JOIN members m ON m.id = r.anggota_id
          WHERE r.id = ? FOR UPDATE`,
        [regId],
      )
      const reg = rows[0]
      if (!reg) throw new Abort('not_found')
      if (reg.status !== 'Pending') throw new Abort('not_pending')

      let memberId: string | null = null
      if (act === 'Approved') {
        memberId = reg.member_id ?? (await generateDynamicMemberId(t, reg.tahun_daftar ?? currentYearWIB()))
        await t.run(
          `UPDATE members SET member_id = ?, status = 'Active', tampil_di_publik = 1, updated_at = UTC_TIMESTAMP() WHERE id = ?`,
          [memberId, reg.anggota_id],
        )
      } else {
        await t.run(
          `UPDATE members SET status = 'Rejected', tampil_di_publik = 0, updated_at = UTC_TIMESTAMP() WHERE id = ? AND status = 'Pending'`,
          [reg.anggota_id],
        )
      }
      await t.run(
        `UPDATE registrations SET status = ?, pengurus_id = ?, alasan_penolakan = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?`,
        [act, actor.adminId, alasan, regId],
      )
      await writeAudit(t, actor, {
        aksi: act === 'Approved' ? 'registration.approve' : 'registration.reject',
        entitas: 'registrations',
        entitasId: regId,
        detail: memberId ? `member_id ${memberId}` : null,
      })
      return ok({ status: act, member_id: memberId, penerima: { nama: reg.nama, email: reg.email } })
    })
  } catch (err) {
    if (err instanceof Abort) return fail(err.code as 'not_found' | 'not_pending')
    return failFrom('verifyRegistration', err)
  }
}

// ---------- admin: daftar ----------

export const REGISTRATION_STATUSES = ['Pending', 'Approved', 'Rejected'] as const
export type RegistrationStatus = (typeof REGISTRATION_STATUSES)[number]

export type AdminRegistration = {
  id: number
  status: RegistrationStatus
  bukti_bayar: string | null
  alasan_penolakan: string | null
  persetujuan_privasi_at: Date
  created_at: Date
  anggota_id: number
  nama: string
  email: string | null
  institusi: string | null
  tahun_daftar: number | null
  pengurus_id: number | null
}

/** Daftar pendaftaran (admin). `q` mencari nama/email (LIKE di-escape, nilai lewat parameter). */
export async function listRegistrations(
  filter: { status?: RegistrationStatus; q?: string; page?: number; pageSize?: number } = {},
): Promise<Result<Page<AdminRegistration>, GuardFailCode>> {
  try {
    const where: string[] = []
    const params: SqlValue[] = []
    if (filter.status !== undefined) {
      where.push('r.status = ?')
      params.push(oneOf(filter.status, 'status', REGISTRATION_STATUSES))
    }
    const q = typeof filter.q === 'string' ? cleanText(filter.q).slice(0, 100) : ''
    if (q) {
      const like = `%${escapeLike(q)}%`
      where.push('(m.nama LIKE ? OR m.email LIKE ?)')
      params.push(like, like)
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''
    const { page, pageSize, offset } = clampPage(filter.page, filter.pageSize)
    const [countRow] = await db.select<{ n: number }>(
      `SELECT COUNT(*) AS n FROM registrations r JOIN members m ON m.id = r.anggota_id ${whereSql}`,
      params,
    )
    const rows = await db.select<AdminRegistration>(
      `SELECT r.id, r.status, r.bukti_bayar, r.alasan_penolakan, r.persetujuan_privasi_at, r.created_at,
              r.anggota_id, m.nama, m.email, m.institusi, m.tahun_daftar, r.pengurus_id
         FROM registrations r JOIN members m ON m.id = r.anggota_id
         ${whereSql}
        ORDER BY r.created_at DESC, r.id DESC
        LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    )
    return ok({ items: rows, total: Number(countRow?.n ?? 0), page, pageSize })
  } catch (err) {
    return failFrom('listRegistrations', err)
  }
}

export type AdminRegistrationDetail = AdminRegistration & {
  updated_at: Date
  member_id: string | null
  member_status: string
  pengurus_nama: string | null
}

/** Detail satu pendaftaran untuk halaman verifikasi (tanpa nomor_keanggotaan_lama). */
export async function getRegistrationDetail(
  id: number | string,
): Promise<Result<{ item: AdminRegistrationDetail }, GuardFailCode | 'not_found'>> {
  const regId = parseRowId(id)
  if (regId === null) return fail('not_found')
  try {
    const rows = await db.select<AdminRegistrationDetail>(
      `SELECT r.id, r.status, r.bukti_bayar, r.alasan_penolakan, r.persetujuan_privasi_at, r.created_at, r.updated_at,
              r.anggota_id, m.nama, m.email, m.institusi, m.tahun_daftar, m.member_id, m.status AS member_status,
              r.pengurus_id, a.nama AS pengurus_nama
         FROM registrations r
         JOIN members m ON m.id = r.anggota_id
         LEFT JOIN admins a ON a.id = r.pengurus_id
        WHERE r.id = ?`,
      [regId],
    )
    const item = rows[0]
    if (!item) return fail('not_found')
    return ok({ item })
  } catch (err) {
    return failFrom('getRegistrationDetail', err)
  }
}

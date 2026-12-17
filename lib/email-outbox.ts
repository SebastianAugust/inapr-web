import 'server-only'
import { writeAudit, type Actor } from './audit.ts'
import { db, type SqlValue } from './db.ts'
import { failFrom, type GuardFailCode } from './guard.ts'
import { composeMemberApproved, composeMemberRejected, type ComposedMail } from './mail-templates.ts'
import { activeSmtpConfig, isSafeAddress, logMail, sendMail, skipMail, type Mailer, type MailResult } from './mailer.ts'
import { parseRowId } from './normalize.ts'
import { clampPage, fail, ok, type Page, type Result } from './result.ts'

/**
 * Antrean email (tabel email_outbox, R15).
 *
 * Alur aksi admin (setujui/tolak): simpan ke antrean -> coba kirim (dijadwalkan setelah respons lewat `after()`).
 * Kegagalan menyimpan/mengirim TIDAK menggagalkan aksi admin (pemanggil menangkap galat; lihat lib/admin/flows.ts).
 * Baris pending/failed dikirim ulang oleh `npm run mail:flush` (cron) atau tombol "Kirim ulang" (superadmin).
 *
 * Bila SMTP tidak diatur: tidak ada yang disimpan (NOOP, hanya log "email dilewati"), agar data pribadi tidak
 * menumpuk tanpa tujuan dan email lama tidak terkirim tiba-tiba saat SMTP baru diaktifkan.
 */

export const OUTBOX_STATUSES = ['pending', 'sent', 'failed'] as const
export type OutboxStatus = (typeof OUTBOX_STATUSES)[number]

/** Batas percobaan otomatis (mail:flush). "Kirim ulang" manual tidak dibatasi ini. */
export const MAX_AUTO_ATTEMPTS = 10
/** Klaim pengiriman: baris dikunci selama ini agar aksi admin & flush tidak mengirim dua kali. */
export const SEND_LOCK_SECONDS = 120
export const SENT_RETENTION_DAYS = 30

export type OutboxKind = 'member_approved' | 'member_rejected'

export async function enqueueEmail(jenis: OutboxKind, penerima: string, mail: ComposedMail): Promise<number> {
  const res = await db.run(
    `INSERT INTO email_outbox (jenis, penerima, subjek, isi, isi_html, status, percobaan, created_at)
     VALUES (?, ?, ?, ?, ?, 'pending', 0, UTC_TIMESTAMP())`,
    [jenis, penerima, mail.subjek.slice(0, 200), mail.teks, mail.html],
  )
  return res.insertId
}

export type DeliverOutcome = { status: 'sent' | 'failed'; galat?: string } | { status: 'busy' | 'skipped' | 'not_found' }

/** Kirim satu baris antrean (klaim atomik dulu). Galat DB dilempar ke pemanggil. */
export async function deliverOutboxEmail(id: number): Promise<DeliverOutcome> {
  const config = activeSmtpConfig()
  if (!config) return { status: 'skipped' }
  const claim = await db.run(
    `UPDATE email_outbox
        SET dikunci_sampai = DATE_ADD(UTC_TIMESTAMP(), INTERVAL ${SEND_LOCK_SECONDS} SECOND), percobaan = percobaan + 1
      WHERE id = ? AND status <> 'sent' AND (dikunci_sampai IS NULL OR dikunci_sampai < UTC_TIMESTAMP())`,
    [id],
  )
  if (claim.affectedRows === 0) {
    const exists = await db.select<{ id: number }>('SELECT id FROM email_outbox WHERE id = ?', [id])
    return { status: exists.length ? 'busy' : 'not_found' }
  }
  const rows = await db.select<{ jenis: string; penerima: string; subjek: string; isi: string; isi_html: string | null }>(
    'SELECT jenis, penerima, subjek, isi, isi_html FROM email_outbox WHERE id = ?',
    [id],
  )
  const row = rows[0]
  if (!row) return { status: 'not_found' }
  const r = await sendMail({ to: row.penerima, subject: row.subjek, text: row.isi, html: row.isi_html }, config)
  if (r.ok) {
    await db.run(
      "UPDATE email_outbox SET status = 'sent', sent_at = UTC_TIMESTAMP(), galat = NULL, dikunci_sampai = NULL WHERE id = ?",
      [id],
    )
    logMail('email terkirim', { jenis: row.jenis, id })
    return { status: 'sent' }
  }
  await db.run("UPDATE email_outbox SET status = 'failed', galat = ?, dikunci_sampai = NULL WHERE id = ?", [r.galat.slice(0, 100), id])
  logMail('email gagal dikirim (masuk antrean ulang)', { jenis: row.jenis, id, galat: r.galat })
  return { status: 'failed', galat: r.galat }
}

export type Schedule = (task: () => Promise<void>) => void

/** Penjadwal bawaan: jalankan sekarang tanpa menunggu (galat ditangkap di tugas). */
const runDetached: Schedule = (task) => {
  void task()
}

async function queueAndSend(jenis: OutboxKind, email: string | null, compose: () => ComposedMail, schedule: Schedule): Promise<MailResult> {
  if (!activeSmtpConfig()) return skipMail(jenis)
  if (!email || !isSafeAddress(email)) {
    logMail('email dilewati (penerima tanpa alamat valid)', { jenis })
    return { sent: false, skipped: true }
  }
  const id = await enqueueEmail(jenis, email, compose())
  schedule(async () => {
    try {
      await deliverOutboxEmail(id)
    } catch (err) {
      logMail('pengiriman tertunda (galat DB; dikirim ulang oleh mail:flush)', {
        jenis,
        id,
        galat: err instanceof Error ? err.name : typeof err,
      })
    }
  })
  return { sent: false, queued: true }
}

/**
 * Mailer produksi untuk aksi admin: simpan ke antrean lalu kirim lewat `schedule` (server action: `after`).
 * Tes memakai penjadwal yang menunggu tugas selesai.
 */
export function createOutboxMailer(schedule: Schedule = runDetached): Mailer {
  return {
    sendMemberApproved: (to, data) => queueAndSend('member_approved', to.email, () => composeMemberApproved(to.nama, data.member_id), schedule),
    sendMemberRejected: (to, data) => queueAndSend('member_rejected', to.email, () => composeMemberRejected(to.nama, data.alasan), schedule),
  }
}

// ---------- admin ----------

/** "pe***@contoh.example": halaman antrean tidak menampilkan alamat lengkap. */
export function maskAddress(address: string): string {
  const at = address.lastIndexOf('@')
  if (at <= 0) return '***'
  return `${address.slice(0, Math.min(2, at))}***${address.slice(at)}`
}

export type OutboxItem = {
  id: number
  jenis: string
  penerima: string
  subjek: string
  status: OutboxStatus
  percobaan: number
  galat: string | null
  created_at: Date
  sent_at: Date | null
}

/** Daftar antrean (superadmin). TANPA isi email; penerima disamarkan. */
export async function listOutbox(
  filter: { status?: OutboxStatus; page?: number; pageSize?: number } = {},
): Promise<Result<Page<OutboxItem>, GuardFailCode>> {
  try {
    const where: string[] = []
    const params: SqlValue[] = []
    if (filter.status && (OUTBOX_STATUSES as readonly string[]).includes(filter.status)) {
      where.push('status = ?')
      params.push(filter.status)
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''
    const { page, pageSize, offset } = clampPage(filter.page, filter.pageSize)
    const [countRow] = await db.select<{ n: number }>(`SELECT COUNT(*) AS n FROM email_outbox ${whereSql}`, params)
    const rows = await db.select<OutboxItem>(
      `SELECT id, jenis, penerima, subjek, status, percobaan, galat, created_at, sent_at
         FROM email_outbox ${whereSql}
        ORDER BY created_at DESC, id DESC
        LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    )
    const items = rows.map((r) => ({ ...r, id: Number(r.id), percobaan: Number(r.percobaan), penerima: maskAddress(r.penerima) }))
    return ok({ items, total: Number(countRow?.n ?? 0), page, pageSize })
  } catch (err) {
    return failFrom('listOutbox', err)
  }
}

export type ResendFailCode = GuardFailCode | 'not_found' | 'already_sent' | 'not_configured' | 'busy'

/** "Kirim ulang" oleh superadmin: hanya baris pending/failed; hasil dicatat di audit_log (tanpa alamat/isi). */
export async function resendOutboxEmail(
  id: number | string,
  actor: Actor,
): Promise<Result<{ status: 'sent' | 'failed'; galat: string | null }, ResendFailCode>> {
  const rowId = parseRowId(id)
  if (rowId === null) return fail('not_found')
  try {
    const rows = await db.select<{ status: OutboxStatus }>('SELECT status FROM email_outbox WHERE id = ?', [rowId])
    if (!rows[0]) return fail('not_found')
    if (rows[0].status === 'sent') return fail('already_sent')
    if (!activeSmtpConfig()) return fail('not_configured')
    const out = await deliverOutboxEmail(rowId)
    if (out.status === 'not_found') return fail('not_found')
    if (out.status === 'busy') return fail('busy')
    if (out.status === 'skipped') return fail('not_configured')
    const galat = out.status === 'failed' ? (out.galat ?? null) : null
    await writeAudit(db, actor, {
      aksi: 'email.resend',
      entitas: 'email_outbox',
      entitasId: rowId,
      detail: `kirim ulang manual: ${out.status}${galat ? ` (${galat})` : ''}`,
    })
    return ok({ status: out.status, galat })
  } catch (err) {
    return failFrom('resendOutboxEmail', err)
  }
}

// ---------- mail:flush ----------

export type FlushReport = { dicoba: number; terkirim: number; gagal: number; sibuk: number; dihapus: number; smtp: boolean }

/** Kirim ulang pending/failed (percobaan < MAX_AUTO_ATTEMPTS) lalu hapus yang sent > 30 hari. Galat DB dilempar. */
export async function flushOutbox(opts: { limit?: number } = {}): Promise<FlushReport> {
  const limit = Math.max(1, Math.min(500, opts.limit ?? 50))
  const report: FlushReport = { dicoba: 0, terkirim: 0, gagal: 0, sibuk: 0, dihapus: 0, smtp: activeSmtpConfig() !== null }
  if (report.smtp) {
    const rows = await db.select<{ id: number }>(
      `SELECT id FROM email_outbox
        WHERE status IN ('pending', 'failed') AND percobaan < ?
          AND (dikunci_sampai IS NULL OR dikunci_sampai < UTC_TIMESTAMP())
        ORDER BY id ASC LIMIT ?`,
      [MAX_AUTO_ATTEMPTS, limit],
    )
    for (const { id } of rows) {
      report.dicoba++
      const out = await deliverOutboxEmail(Number(id))
      if (out.status === 'sent') report.terkirim++
      else if (out.status === 'failed') report.gagal++
      else report.sibuk++
    }
  }
  report.dihapus = await purgeSentEmails()
  return report
}

/** Retensi: hapus email terkirim lebih tua dari 30 hari. */
export async function purgeSentEmails(days: number = SENT_RETENTION_DAYS): Promise<number> {
  const d = Math.max(1, Math.floor(days))
  const res = await db.run(
    `DELETE FROM email_outbox WHERE status = 'sent' AND sent_at < DATE_SUB(UTC_TIMESTAMP(), INTERVAL ${d} DAY) LIMIT 5000`,
  )
  return res.affectedRows
}

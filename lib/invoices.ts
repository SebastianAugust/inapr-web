import 'server-only'
import { db, tx, type SqlValue } from './db.ts'
import { writeAudit, type Actor } from './audit.ts'
import { Abort, failFrom, type GuardFailCode } from './guard.ts'
import { generateInvoiceNumber } from './id_generator.ts'
import { cleanText, escapeLike, InvalidInput, oneOf, parseRowId } from './normalize.ts'
import { clampPage, fail, ok, type Page, type Result } from './result.ts'
import { canTransitionInvoice, INVOICE_STATUSES, parseAmount, type InvoiceStatus } from './rules.ts'

/** Invoice (FR-013, BR-24): nomor atomik lewat generator yang sama dengan Member ID. */

export type { InvoiceStatus } from './rules.ts'

export type Invoice = {
  id: number
  nomor_invoice: string
  anggota_id: number | null
  peserta_id: number | null
  /** DECIMAL sebagai string (tanpa pembulatan float). */
  jumlah: string
  status: InvoiceStatus
  created_at: Date
  updated_at: Date
}

/** Buat invoice untuk TEPAT SATU dari anggota/peserta; jumlah > 0. Nomor diterbitkan di transaksi yang sama. */
export async function createInvoice(
  input: { anggota_id?: number | string | null; peserta_id?: number | string | null; jumlah: number | string },
  actor: Actor,
): Promise<Result<{ id: number; nomor_invoice: string }, GuardFailCode | 'not_found'>> {
  try {
    const anggota = input.anggota_id === undefined || input.anggota_id === null ? null : parseRowId(input.anggota_id)
    const peserta = input.peserta_id === undefined || input.peserta_id === null ? null : parseRowId(input.peserta_id)
    if (input.anggota_id != null && anggota === null) throw new InvalidInput('anggota_id')
    if (input.peserta_id != null && peserta === null) throw new InvalidInput('peserta_id')
    if ((anggota === null) === (peserta === null)) throw new InvalidInput('anggota_id')
    const jumlah = parseAmount(input.jumlah)
    if (jumlah === null) throw new InvalidInput('jumlah')

    return await tx(async (t) => {
      const ref = anggota !== null
        ? await t.select<{ id: number }>('SELECT id FROM members WHERE id = ? FOR UPDATE', [anggota])
        : await t.select<{ id: number }>('SELECT id FROM activity_participants WHERE id = ? FOR UPDATE', [peserta])
      if (!ref[0]) throw new Abort('not_found')
      const nomor = await generateInvoiceNumber(t)
      const res = await t.run(
        `INSERT INTO invoices (nomor_invoice, anggota_id, peserta_id, jumlah, status) VALUES (?, ?, ?, ?, 'Pending')`,
        [nomor, anggota, peserta, jumlah],
      )
      await writeAudit(t, actor, { aksi: 'invoice.create', entitas: 'invoices', entitasId: res.insertId, detail: `${nomor} ${jumlah}` })
      return ok({ id: res.insertId, nomor_invoice: nomor })
    })
  } catch (err) {
    if (err instanceof Abort) return fail('not_found')
    return failFrom('createInvoice', err)
  }
}

/** Ubah status dengan validasi transisi (lihat canTransitionInvoice); Paid -> lainnya hanya superadmin. */
export async function updateInvoiceStatus(
  invoiceId: number | string,
  status: InvoiceStatus,
  actor: Actor,
): Promise<Result<{ from: InvoiceStatus; to: InvoiceStatus }, GuardFailCode | 'not_found'>> {
  const id = parseRowId(invoiceId)
  if (id === null) return fail('not_found')
  try {
    const to = oneOf(status, 'status', INVOICE_STATUSES)
    return await tx(async (t) => {
      const rows = await t.select<{ status: InvoiceStatus }>('SELECT status FROM invoices WHERE id = ? FOR UPDATE', [id])
      const cur = rows[0]
      if (!cur) throw new Abort('not_found')
      if (!canTransitionInvoice(cur.status, to, { superadmin: actor.superadmin === true })) throw new Abort('conflict')
      await t.run('UPDATE invoices SET status = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?', [to, id])
      await writeAudit(t, actor, { aksi: 'invoice.status', entitas: 'invoices', entitasId: id, detail: `${cur.status} -> ${to}` })
      return ok({ from: cur.status, to })
    })
  } catch (err) {
    if (err instanceof Abort) return fail(err.code as 'not_found' | 'conflict')
    return failFrom('updateInvoiceStatus', err)
  }
}

/** Invoice + nama pihak tertagih (tanpa email) untuk panel admin. */
export type AdminInvoice = Invoice & {
  anggota_nama: string | null
  anggota_member_id: string | null
  peserta_nama: string | null
  kegiatan_id: number | null
  kegiatan_tema: string | null
}

const ADMIN_SELECT = `SELECT i.id, i.nomor_invoice, i.anggota_id, i.peserta_id, i.jumlah, i.status, i.created_at, i.updated_at,
       m.nama AS anggota_nama, m.member_id AS anggota_member_id,
       p.nama AS peserta_nama, p.kegiatan_id AS kegiatan_id, a.tema AS kegiatan_tema
  FROM invoices i
  LEFT JOIN members m ON m.id = i.anggota_id
  LEFT JOIN activity_participants p ON p.id = i.peserta_id
  LEFT JOIN activities a ON a.id = p.kegiatan_id`

function toAdminInvoice(r: AdminInvoice): AdminInvoice {
  return {
    ...r,
    id: Number(r.id),
    anggota_id: r.anggota_id === null ? null : Number(r.anggota_id),
    peserta_id: r.peserta_id === null ? null : Number(r.peserta_id),
    kegiatan_id: r.kegiatan_id === null ? null : Number(r.kegiatan_id),
    jumlah: String(r.jumlah),
  }
}

export async function listInvoices(
  filter: { status?: InvoiceStatus; q?: string; page?: number; pageSize?: number } = {},
): Promise<Result<Page<AdminInvoice>, GuardFailCode>> {
  try {
    const where: string[] = []
    const params: SqlValue[] = []
    if (filter.status !== undefined) {
      where.push('i.status = ?')
      params.push(oneOf(filter.status, 'status', INVOICE_STATUSES))
    }
    const q = typeof filter.q === 'string' ? cleanText(filter.q).slice(0, 100) : ''
    if (q) {
      const like = `%${escapeLike(q)}%`
      where.push('(i.nomor_invoice LIKE ? OR m.nama LIKE ? OR p.nama LIKE ?)')
      params.push(like, like, like)
    }
    const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : ''
    const { page, pageSize, offset } = clampPage(filter.page, filter.pageSize)
    const [countRow] = await db.select<{ n: number }>(
      `SELECT COUNT(*) AS n FROM invoices i
         LEFT JOIN members m ON m.id = i.anggota_id
         LEFT JOIN activity_participants p ON p.id = i.peserta_id ${whereSql}`,
      params,
    )
    const rows = await db.select<AdminInvoice>(`${ADMIN_SELECT} ${whereSql} ORDER BY i.created_at DESC, i.id DESC LIMIT ? OFFSET ?`, [
      ...params,
      pageSize,
      offset,
    ])
    return ok({ items: rows.map(toAdminInvoice), total: Number(countRow?.n ?? 0), page, pageSize })
  } catch (err) {
    return failFrom('listInvoices', err)
  }
}

export async function getInvoice(id: number | string): Promise<Result<{ item: AdminInvoice }, GuardFailCode | 'not_found'>> {
  const rowId = parseRowId(id)
  if (rowId === null) return fail('not_found')
  try {
    const rows = await db.select<AdminInvoice>(`${ADMIN_SELECT} WHERE i.id = ?`, [rowId])
    return rows[0] ? ok({ item: toAdminInvoice(rows[0]) }) : fail('not_found')
  } catch (err) {
    return failFrom('getInvoice', err)
  }
}

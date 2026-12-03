import 'server-only'
import { db, tx, type Db } from './db.ts'
import { writeAudit, type Actor } from './audit.ts'
import { failFrom, type GuardFailCode } from './guard.ts'
import { reqInt, InvalidInput } from './normalize.ts'
import { fail, ok, type Result } from './result.ts'
import { currentYearWIB, formatNumberPattern, validatePattern } from './rules.ts'

/**
 * Generator nomor ATOMIK (BR-21 member, BR-24/FR-013 invoice).
 * Harus dipanggil di dalam tx() pemanggil: baris number_settings dikunci (SELECT ... FOR UPDATE)
 * sampai transaksi pemanggil selesai, sehingga permintaan paralel antre dan nomor tidak pernah ganda.
 * Bila transaksi pemanggil di-rollback, penghitung ikut kembali (tidak ada nomor bolong).
 * Tidak ada fallback: pengaturan tidak ada -> NumberSettingMissing.
 */

export class NumberSettingMissing extends Error {
  jenis: string
  constructor(jenis: string) {
    super('pengaturan nomor tidak ada')
    this.name = 'NumberSettingMissing'
    this.jenis = jenis
  }
}

type SettingRow = { pola: string; penghitung_terakhir: number | string }

export async function generateNumber(t: Db, jenis: string, tahun: number): Promise<string> {
  if (!t.inTransaction) throw new Error('generateNumber harus dipanggil di dalam tx()')
  const rows = await t.select<SettingRow>(
    'SELECT pola, penghitung_terakhir FROM number_settings WHERE jenis = ? FOR UPDATE',
    [jenis],
  )
  const row = rows[0]
  if (!row) {
    console.error('[id_generator] pengaturan nomor tidak ada untuk jenis:', jenis)
    throw new NumberSettingMissing(jenis)
  }
  const next = Number(row.penghitung_terakhir) + 1
  const nomor = formatNumberPattern(row.pola, tahun, next)
  await t.run('UPDATE number_settings SET penghitung_terakhir = ?, updated_at = UTC_TIMESTAMP() WHERE jenis = ?', [
    next,
    jenis,
  ])
  return nomor
}

/** Member ID resmi, mis. INAPR-2026-001. */
export function generateDynamicMemberId(t: Db, tahunDaftar: number): Promise<string> {
  return generateNumber(t, 'member', tahunDaftar)
}

/** Nomor invoice, mis. INV-2026-001 (tahun berjalan WIB). */
export function generateInvoiceNumber(t: Db, tahun: number = currentYearWIB()): Promise<string> {
  return generateNumber(t, 'invoice', tahun)
}

// ---------- admin (dipakai R8: superadmin) ----------

export type NumberSetting = { jenis: string; pola: string; penghitung_terakhir: number; updated_at: Date }

export async function getNumberSettings(): Promise<Result<{ items: NumberSetting[] }, GuardFailCode>> {
  try {
    const rows = await db.select<NumberSetting>(
      'SELECT jenis, pola, penghitung_terakhir, updated_at FROM number_settings ORDER BY jenis',
    )
    return ok({ items: rows.map((r) => ({ ...r, penghitung_terakhir: Number(r.penghitung_terakhir) })) })
  } catch (err) {
    return failFrom('getNumberSettings', err)
  }
}

/** Ubah pola dan/atau penghitung. Penghitung hanya boleh naik (tidak pernah turun). */
export async function updateNumberSetting(
  jenis: string,
  patch: { pola?: string; penghitung_terakhir?: number },
  actor: Actor,
): Promise<Result<Record<never, never>, GuardFailCode | 'not_found'>> {
  try {
    if (patch.pola !== undefined && !validatePattern(patch.pola)) throw new InvalidInput('pola')
    const counter =
      patch.penghitung_terakhir === undefined ? undefined : reqInt(patch.penghitung_terakhir, 'penghitung_terakhir', 0, 4294967295)
    return await tx(async (t) => {
      const rows = await t.select<SettingRow>(
        'SELECT pola, penghitung_terakhir FROM number_settings WHERE jenis = ? FOR UPDATE',
        [jenis],
      )
      const row = rows[0]
      if (!row) return fail('not_found')
      if (counter !== undefined && counter < Number(row.penghitung_terakhir)) return fail('invalid', 'penghitung_terakhir')
      const pola = patch.pola ?? row.pola
      const penghitung = counter ?? Number(row.penghitung_terakhir)
      await t.run(
        'UPDATE number_settings SET pola = ?, penghitung_terakhir = ?, updated_at = UTC_TIMESTAMP() WHERE jenis = ?',
        [pola, penghitung, jenis],
      )
      await writeAudit(t, actor, {
        aksi: 'number_setting.update',
        entitas: 'number_settings',
        entitasId: jenis,
        detail: `pola: ${row.pola} -> ${pola}; penghitung: ${row.penghitung_terakhir} -> ${penghitung}`,
      })
      return ok({})
    })
  } catch (err) {
    return failFrom('updateNumberSetting', err)
  }
}

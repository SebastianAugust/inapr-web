import 'server-only'
import type { Db } from './db.ts'

/** Pelaku aksi admin. adminId null = sistem/skrip. */
export type Actor = { adminId: number | null; ip?: string | null; superadmin?: boolean }

export type AuditEntry = {
  aksi: string
  entitas: string
  entitasId?: string | number | null
  /** Ringkasan singkat TANPA data pribadi (tanpa email, nomor lama, password, isi bukti bayar). */
  detail?: string | null
}

/** Menulis satu baris audit_log; dipanggil di dalam transaksi yang sama dengan mutasinya. */
export async function writeAudit(t: Db, actor: Actor, entry: AuditEntry): Promise<void> {
  await t.run(
    'INSERT INTO audit_log (admin_id, aksi, entitas, entitas_id, detail, ip, created_at) VALUES (?, ?, ?, ?, ?, ?, UTC_TIMESTAMP())',
    [
      actor.adminId,
      entry.aksi.slice(0, 64),
      entry.entitas.slice(0, 50),
      entry.entitasId === undefined || entry.entitasId === null ? null : String(entry.entitasId).slice(0, 64),
      entry.detail ? entry.detail.slice(0, 1000) : null,
      actor.ip ? actor.ip.slice(0, 45) : null,
    ],
  )
}

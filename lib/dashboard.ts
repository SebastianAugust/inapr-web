import 'server-only'
import { db } from './db.ts'
import { failFrom, type GuardFailCode } from './guard.ts'
import { ok, type Result } from './result.ts'
import { todayWIB } from './rules.ts'

/** Angka ringkas dasbor admin (satu query agregat). */
export type DashboardStats = {
  pendaftaran_menunggu: number
  anggota_aktif: number
  /** Kegiatan yang tanggal (atau tanggal_selesai) ≥ hari ini WIB, terbit maupun belum. */
  kegiatan_mendatang: number
  /** Invoice berstatus Pending. */
  invoice_belum_dibayar: number
}

export async function getDashboardStats(now: Date = new Date()): Promise<Result<{ stats: DashboardStats }, GuardFailCode>> {
  try {
    const today = todayWIB(now)
    const rows = await db.select<Record<keyof DashboardStats, number | string>>(
      `SELECT
         (SELECT COUNT(*) FROM registrations WHERE status = 'Pending') AS pendaftaran_menunggu,
         (SELECT COUNT(*) FROM members WHERE status = 'Active') AS anggota_aktif,
         (SELECT COUNT(*) FROM activities WHERE COALESCE(tanggal_selesai, tanggal) >= ?) AS kegiatan_mendatang,
         (SELECT COUNT(*) FROM invoices WHERE status = 'Pending') AS invoice_belum_dibayar`,
      [today],
    )
    const r = rows[0]
    return ok({
      stats: {
        pendaftaran_menunggu: Number(r?.pendaftaran_menunggu ?? 0),
        anggota_aktif: Number(r?.anggota_aktif ?? 0),
        kegiatan_mendatang: Number(r?.kegiatan_mendatang ?? 0),
        invoice_belum_dibayar: Number(r?.invoice_belum_dibayar ?? 0),
      },
    })
  } catch (err) {
    return failFrom('getDashboardStats', err)
  }
}

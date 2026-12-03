import 'server-only'
import { requireAdminApi } from '../auth/dal.ts'
import { ADMIN_ERR } from '../auth/admin-http.ts'
import { ADMIN_RESPONSE_HEADERS } from '../auth/constants.ts'
import { clientIp } from '../http.ts'
import { exportMembers, MEMBER_STATUSES } from '../members.ts'
import { todayWIB } from '../rules.ts'
import { exportParticipants } from '../webinar_registrations.ts'
import { MEMBER_CSV_HEADER, PARTICIPANT_CSV_HEADER, toCsv } from './csv.ts'
import { formatDateTime, MEMBER_STATUS_LABEL } from './format.ts'
import { parseEnum, parseIdParam, parseQuery, parseYesNo } from './schemas.ts'

/**
 * GET /api/admin/members/export?status=&tampil=ya|tidak&q= — CSV anggota (semua admin).
 * Kolom (MEMBER_CSV_HEADER): nama, institusi, email, status, tahun. Email ikut sejak R14 (keputusan pemilik proyek,
 * seragam dengan ekspor peserta). TANPA Member ID dan nomor keanggotaan lama.
 * SEMUA sel (termasuk email) dinetralkan dari CSV/formula injection (lib/admin/csv.ts). Ekspor dicatat di audit_log
 * (jumlah baris saja, tanpa isi data).
 */
export async function membersExportGet(req: Request): Promise<Response> {
  try {
    const auth = await requireAdminApi(req)
    if (!auth.ok) return auth.response
    const url = new URL(req.url)
    const get = (k: string) => url.searchParams.get(k) ?? undefined
    const filter = {
      status: parseEnum(get('status'), MEMBER_STATUSES),
      tampil_di_publik: parseYesNo(get('tampil')),
      q: parseQuery(get('q')),
    }
    const ip = clientIp(req)
    const res = await exportMembers(filter, { adminId: auth.session.adminId, ip: ip === 'unknown' ? null : ip })
    if (!res.ok) return res.code === 'unavailable' ? ADMIN_ERR.unavailable() : ADMIN_ERR.server()
    const csv = toCsv(
      MEMBER_CSV_HEADER,
      res.items.map((m) => [m.nama, m.institusi, m.email, MEMBER_STATUS_LABEL[m.status] ?? m.status, m.tahun_daftar]),
    )
    const filename = `anggota-inapr-${todayWIB()}.csv`
    return new Response(csv, {
      status: 200,
      headers: {
        ...ADMIN_RESPONSE_HEADERS,
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}"`,
        'X-Content-Type-Options': 'nosniff',
        ...(res.truncated ? { 'X-Export-Truncated': '1' } : {}),
      },
    })
  } catch (err) {
    console.error('[admin] ekspor anggota gagal:', err instanceof Error ? err.name : typeof err)
    return ADMIN_ERR.server()
  }
}

/**
 * GET /api/admin/participants/export?kegiatan=ID&q= — CSV peserta satu kegiatan (semua admin).
 * Sel dinetralkan dari CSV/formula injection (lib/admin/csv.ts). Ekspor dicatat di audit_log (jumlah baris saja).
 */
export async function participantsExportGet(req: Request): Promise<Response> {
  try {
    const auth = await requireAdminApi(req)
    if (!auth.ok) return auth.response
    const url = new URL(req.url)
    const kegiatan = parseIdParam(url.searchParams.get('kegiatan') ?? undefined)
    if (kegiatan === undefined) return ADMIN_ERR.notFound()
    const ip = clientIp(req)
    const res = await exportParticipants(
      kegiatan,
      { q: parseQuery(url.searchParams.get('q') ?? undefined) },
      { adminId: auth.session.adminId, ip: ip === 'unknown' ? null : ip },
    )
    if (!res.ok) {
      if (res.code === 'not_found') return ADMIN_ERR.notFound()
      return res.code === 'unavailable' ? ADMIN_ERR.unavailable() : ADMIN_ERR.server()
    }
    const csv = toCsv(
      PARTICIPANT_CSV_HEADER,
      res.items.map((p) => [p.nama, p.email, p.institusi, p.status_kehadiran, formatDateTime(p.created_at)]),
    )
    return new Response(csv, {
      status: 200,
      headers: {
        ...ADMIN_RESPONSE_HEADERS,
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="peserta-kegiatan-${kegiatan}-${todayWIB()}.csv"`,
        'X-Content-Type-Options': 'nosniff',
        ...(res.truncated ? { 'X-Export-Truncated': '1' } : {}),
      },
    })
  } catch (err) {
    console.error('[admin] ekspor peserta gagal:', err instanceof Error ? err.name : typeof err)
    return ADMIN_ERR.server()
  }
}

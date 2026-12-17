import 'server-only'
import { requireAdminApi } from '../auth/dal.ts'
import { ADMIN_ERR, adminMethodNotAllowed } from '../auth/admin-http.ts'
import { ADMIN_RESPONSE_HEADERS, UPLOAD_VIEW_CSP } from '../auth/constants.ts'
import { clientIp } from '../http.ts'
import { isUploadId, safeDownloadName } from '../upload-core.ts'
import { readUploadForAdmin } from '../uploads.ts'

/**
 * GET /admin/berkas/[id][?unduh=1] — sajikan bukti bayar ke admin (pengurus & superadmin) yang masuk.
 * Tanpa cookie: proxy mengalihkan ke /admin/login; sesi tidak valid: 401 JSON. Content-Type dari deteksi server,
 * nosniff, inline (atau attachment bila ?unduh=1) dengan nama aman, CSP sandbox, no-store. Setiap akses diaudit.
 */
export async function uploadViewGet(req: Request, id: string): Promise<Response> {
  try {
    const auth = await requireAdminApi(req)
    if (!auth.ok) return auth.response
    if (!isUploadId(id)) return ADMIN_ERR.notFound()
    const download = new URL(req.url).searchParams.get('unduh') === '1'
    const ip = clientIp(req)
    const r = await readUploadForAdmin(id, { adminId: auth.session.adminId, ip: ip === 'unknown' ? null : ip }, { download })
    if (!r.ok) {
      if (r.code === 'not_found') return ADMIN_ERR.notFound()
      if (r.code === 'unavailable' || r.code === 'not_configured') return ADMIN_ERR.unavailable()
      return ADMIN_ERR.server()
    }
    const name = safeDownloadName(id, r.mime, r.registrationId)
    return new Response(new Uint8Array(r.data), {
      status: 200,
      headers: {
        ...ADMIN_RESPONSE_HEADERS,
        'Content-Type': r.mime,
        'Content-Length': String(r.data.length),
        'X-Content-Type-Options': 'nosniff',
        'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="${name}"`,
        'Content-Security-Policy': UPLOAD_VIEW_CSP,
        'Cross-Origin-Resource-Policy': 'same-origin',
        'Cache-Control': 'no-store',
      },
    })
  } catch (err) {
    console.error('[admin] berkas gagal:', err instanceof Error ? err.name : typeof err)
    return ADMIN_ERR.server()
  }
}

export const uploadViewNotAllowed = async () => adminMethodNotAllowed(['GET'])

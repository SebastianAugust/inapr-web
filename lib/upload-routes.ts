import 'server-only'
import { clientIp, error, ERR, isAllowedOrigin, json } from './http.ts'
import { limitUploadIp } from './rate-limit.ts'
import {
  detectUploadType,
  MAX_UPLOAD_BYTES,
  MULTIPART_OVERHEAD_BYTES,
  parseMultipartBoundary,
  parseSingleFileMultipart,
  readLimitedBody,
  UPLOAD_MSG,
} from './upload-core.ts'
import { activeUploadConfig, saveUpload } from './uploads.ts'

/**
 * POST /api/public/uploads (multipart/form-data, satu berkas `berkas`) -> 200 {"ok":true,"id":"<32 hex>"}.
 * Urutan: asal (403) -> fitur aktif (503) -> rate limit IP (429) -> Content-Type multipart (415) -> ukuran streaming (413)
 * -> multipart satu berkas (400/413) -> magic bytes + struktur + konten aktif (415) -> kuota (503) -> simpan.
 * Tanpa Set-Cookie, tanpa CORS, no-store. Log: alasan singkat saja (tanpa nama berkas, isi, IP).
 */
function reject(what: string): void {
  console.error('[api] uploads tolak:', what)
}

export async function postUpload(req: Request): Promise<Response> {
  if (!isAllowedOrigin(req)) {
    reject('asal tidak diizinkan (403)')
    return error(403, 'asal permintaan tidak diizinkan')
  }
  if (!activeUploadConfig()) {
    reject('UPLOAD_DIR belum dikonfigurasi (503)')
    return error(503, 'unggah berkas belum tersedia')
  }
  const lim = limitUploadIp(clientIp(req))
  if (!lim.ok) {
    reject('rate limit IP (429)')
    return error(429, 'terlalu banyak unggahan, coba lagi nanti', { 'Retry-After': String(lim.retryAfterSec) })
  }
  const boundary = parseMultipartBoundary(req.headers.get('content-type'))
  if (!boundary) {
    reject('Content-Type bukan multipart/form-data (415)')
    return error(415, UPLOAD_MSG.notMultipart)
  }
  const body = await readLimitedBody(req, MAX_UPLOAD_BYTES + MULTIPART_OVERHEAD_BYTES)
  if (!body.ok) {
    reject(`${body.reason} (${body.status})`)
    return error(body.status, body.error)
  }
  const part = parseSingleFileMultipart(body.bytes, boundary)
  if (!part.ok) {
    reject(`${part.reason} (${part.status})`)
    return error(part.status, part.error)
  }
  const det = detectUploadType(part.data)
  if (!det.ok) {
    reject(`${det.reason} (${det.status})`)
    return error(det.status, det.error)
  }
  const saved = await saveUpload(part.data, det.mime)
  if (!saved.ok) {
    switch (saved.code) {
      case 'quota':
        reject('kuota unggahan tak tertaut penuh (503)')
        return error(503, 'unggah berkas sedang penuh, coba lagi nanti', { 'Retry-After': '3600' })
      case 'not_configured':
        return error(503, 'unggah berkas belum tersedia')
      case 'unavailable':
        reject('database tidak tersedia (503)')
        return ERR.unavailable()
      default:
        reject(`gagal menyimpan: ${saved.code} (500)`)
        return ERR.server()
    }
  }
  return json({ ok: true, id: saved.id })
}

/** Respons JSON untuk /api/admin/*: selalu no-store, noindex/nofollow, tidak boleh di-frame. */
import { json } from '../http.ts'
import { ADMIN_RESPONSE_HEADERS } from './constants.ts'

export function adminJson(body: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return json(body, { status, cache: 'no-store', headers: { ...ADMIN_RESPONSE_HEADERS, ...headers } })
}

export function adminError(status: number, message: string, headers: Record<string, string> = {}): Response {
  return adminJson({ ok: false, error: message }, status, headers)
}

export const ADMIN_ERR = {
  unauthorized: () => adminError(401, 'belum masuk'),
  forbidden: () => adminError(403, 'akses ditolak'),
  badOrigin: () => adminError(403, 'asal permintaan tidak diizinkan'),
  unavailable: () => adminError(503, 'layanan sedang tidak tersedia', { 'Retry-After': '60' }),
  notFound: () => adminError(404, 'tidak ditemukan'),
  server: () => adminError(500, 'terjadi kesalahan server'),
} as const

export function adminMethodNotAllowed(allow: readonly string[]): Response {
  return adminError(405, 'metode tidak diizinkan', { Allow: allow.join(', ') })
}

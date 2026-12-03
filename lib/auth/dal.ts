import 'server-only'
import { cache } from 'react'
import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { connection } from 'next/server'
import { DbError } from '../db.ts'
import { ADMIN_ERR } from './admin-http.ts'
import { type AdminRole, ADMIN_LOGIN_PAGE, isSessionTokenFormat, sessionCookieName } from './constants.ts'
import { isSameOriginRequest } from './request-guard.ts'
import { type AdminSession, hasRole, validateSession } from './session.ts'
import { mysqlAuthStore } from './store-mysql.ts'

/**
 * Data Access Layer autentikasi admin. WAJIB dipanggil di SETIAP server component, server action, dan route handler
 * admin — proxy.ts hanya pemeriksaan optimistis (keberadaan cookie), bukan verifikasi.
 *
 *   Halaman/aksi : const admin = await requireAdmin()            // redirect ke /admin/login bila tidak sah
 *                  const admin = await requireRole('superadmin') // redirect ke /admin bila peran kurang
 *   Route handler: const auth = await requireAdminApi(req, { mutation: true })
 *                  if (!auth.ok) return auth.response            // 401/403/503 JSON
 */

export type SessionState = { status: 'ok'; session: AdminSession } | { status: 'none' } | { status: 'unavailable' }

/** Dilempar requireAdmin() bila database tidak bisa dihubungi (ditangkap app/admin/error.tsx). */
export class AdminUnavailableError extends Error {
  constructor() {
    super('layanan admin sedang tidak tersedia')
    this.name = 'AdminUnavailableError'
  }
}

/** Token sesi mentah dari cookie permintaan (atau undefined). */
export async function readSessionToken(): Promise<string | undefined> {
  const value = (await cookies()).get(sessionCookieName())?.value
  return isSessionTokenFormat(value) ? value : undefined
}

/** Satu kali per render (React cache); di route handler/aksi tiap panggilan memeriksa ulang. */
export const getAdminSession = cache(async (): Promise<SessionState> => {
  const token = await readSessionToken()
  if (!token) return { status: 'none' }
  // Pemeriksaan kedaluwarsa memakai waktu sekarang: wajib saat permintaan, bukan saat prerender.
  await connection()
  try {
    const session = await validateSession(mysqlAuthStore, token)
    return session ? { status: 'ok', session } : { status: 'none' }
  } catch (err) {
    if (err instanceof DbError) return { status: 'unavailable' }
    throw err
  }
})

export async function requireAdmin(): Promise<AdminSession> {
  const state = await getAdminSession()
  if (state.status === 'unavailable') throw new AdminUnavailableError()
  if (state.status !== 'ok') redirect(ADMIN_LOGIN_PAGE)
  return state.session
}

export async function requireRole(role: AdminRole): Promise<AdminSession> {
  const session = await requireAdmin()
  if (!hasRole(session, role)) redirect('/admin')
  return session
}

export type ApiAuth = { ok: true; session: AdminSession } | { ok: false; response: Response }

/**
 * Untuk route handler /api/admin/*. `mutation: true` (default untuk metode selain GET/HEAD/OPTIONS)
 * juga memeriksa Origin/Sec-Fetch-Site same-origin.
 */
export async function requireAdminApi(req: Request, opts: { role?: AdminRole; mutation?: boolean } = {}): Promise<ApiAuth> {
  const mutation = opts.mutation ?? !['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase())
  if (mutation && !isSameOriginRequest(req.headers)) return { ok: false, response: ADMIN_ERR.badOrigin() }
  const state = await getAdminSession()
  if (state.status === 'unavailable') return { ok: false, response: ADMIN_ERR.unavailable() }
  if (state.status !== 'ok') return { ok: false, response: ADMIN_ERR.unauthorized() }
  if (opts.role && !hasRole(state.session, opts.role)) return { ok: false, response: ADMIN_ERR.forbidden() }
  return { ok: true, session: state.session }
}

/** DTO minimal untuk klien (tanpa email/id sesi). */
export function toAdminDto(s: AdminSession): { nama: string; peran: AdminRole } {
  return { nama: s.nama, peran: s.peran }
}

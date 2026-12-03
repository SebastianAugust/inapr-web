import 'server-only'
import { cookies } from 'next/headers'
import { DbError } from '../db.ts'
import { clientIp, padResponseTime, readJsonBody } from '../http.ts'
import { limitLoginEmail, limitLoginIp } from '../rate-limit.ts'
import { ADMIN_ERR, adminError, adminJson, adminMethodNotAllowed } from './admin-http.ts'
import { isSessionTokenFormat, LOGIN_FAILED_MESSAGE, sessionCookieName } from './constants.ts'
import { requireAdminApi, toAdminDto } from './dal.ts'
import { attemptLogin, normalizeLoginEmail, type LoginResult } from './login.ts'
import { isSameOriginRequest } from './request-guard.ts'
import { hashSessionToken, sessionCookieOptions } from './session.ts'
import { mysqlAuthStore } from './store-mysql.ts'

/**
 * Logika route /api/admin/* (berkas route.ts hanya meneruskan ke sini).
 * Log hanya label + nama kelas galat; tidak pernah email, password, token, atau badan permintaan.
 */

const LOGIN_BODY_MAX = 2048

function logErr(label: string, err: unknown): void {
  const name = err instanceof Error ? err.name : typeof err
  console.error('[admin-api]', label, 'galat:', name)
}

function tooMany(retryAfterSec: number): Response {
  return adminError(429, 'terlalu banyak percobaan, coba lagi nanti', { 'Retry-After': String(retryAfterSec) })
}

function validLoginInput(v: Record<string, unknown>): { email: string; password: string } | null {
  const { email, password } = v
  if (typeof email !== 'string' || typeof password !== 'string') return null
  const e = normalizeLoginEmail(email)
  if (e.length < 3 || e.length > 254 || /\s/.test(e) || !/^[^@]+@[^@]+$/.test(e)) return null
  if (password.length < 1 || password.length > 1024) return null
  return { email: e, password }
}

/** Cookie penghapus: flag sama dengan cookie sesi (awalan __Host- butuh Secure agar diterima peramban). */
async function clearSessionCookie(): Promise<void> {
  ;(await cookies()).set(sessionCookieName(), '', { ...sessionCookieOptions(new Date(0)), maxAge: 0 })
}

export async function loginPost(req: Request): Promise<Response> {
  const started = Date.now()
  try {
    if (!isSameOriginRequest(req.headers)) return ADMIN_ERR.badOrigin()
    const ip = clientIp(req)
    const ipLimit = limitLoginIp(ip)
    if (!ipLimit.ok) return tooMany(ipLimit.retryAfterSec)

    const body = await readJsonBody(req, LOGIN_BODY_MAX)
    if (!body.ok) return adminError(body.status, body.error)
    const input = validLoginInput(body.value)
    if (!input) return adminError(400, 'Email dan kata sandi wajib diisi dengan benar.')

    const emailLimit = limitLoginEmail(input.email)
    if (!emailLimit.ok) return tooMany(emailLimit.retryAfterSec)

    const jar = await cookies()
    const previous = jar.get(sessionCookieName())?.value
    let result: LoginResult
    try {
      result = await attemptLogin(mysqlAuthStore, input, {
        ip,
        userAgent: req.headers.get('user-agent'),
        previousToken: isSessionTokenFormat(previous) ? previous : null,
      })
    } catch (err) {
      if (err instanceof DbError) {
        if (err.code === 'not_configured') console.error('[admin-api] login: database belum dikonfigurasi')
        return ADMIN_ERR.unavailable()
      }
      throw err
    }
    // Samakan durasi sukses/gagal (penulisan DB berbeda jumlahnya).
    await padResponseTime(started, 400, 100)
    if (!result.ok) return adminError(401, LOGIN_FAILED_MESSAGE)
    jar.set(sessionCookieName(), result.token, sessionCookieOptions(result.expires))
    return adminJson({ ok: true, admin: { nama: result.admin.nama, peran: result.admin.peran } })
  } catch (err) {
    logErr('login', err)
    return ADMIN_ERR.server()
  }
}

export async function logoutPost(req: Request): Promise<Response> {
  try {
    if (!isSameOriginRequest(req.headers)) return ADMIN_ERR.badOrigin()
    const token = (await cookies()).get(sessionCookieName())?.value
    // Cookie selalu dihapus di peramban, apa pun hasil DB.
    await clearSessionCookie()
    if (!isSessionTokenFormat(token)) return adminJson({ ok: true })
    try {
      const row = await mysqlAuthStore.findSession(hashSessionToken(token))
      if (row) {
        await mysqlAuthStore.deleteSessionById(row.sessionId)
        await mysqlAuthStore.audit({
          adminId: row.adminId,
          aksi: 'logout',
          entitas: 'admin',
          entitasId: row.adminId,
          ip: clientIp(req),
        })
      }
    } catch (err) {
      if (err instanceof DbError) return ADMIN_ERR.unavailable()
      throw err
    }
    return adminJson({ ok: true })
  } catch (err) {
    logErr('logout', err)
    return ADMIN_ERR.server()
  }
}

export async function meGet(req: Request): Promise<Response> {
  try {
    const auth = await requireAdminApi(req)
    if (!auth.ok) return auth.response
    return adminJson({ ok: true, admin: toAdminDto(auth.session) })
  } catch (err) {
    logErr('me', err)
    return ADMIN_ERR.server()
  }
}

/** Path /api/admin/* lain: tetap butuh sesi sah (401), lalu 404 JSON. */
export async function adminNotFound(req: Request): Promise<Response> {
  try {
    const auth = await requireAdminApi(req)
    if (!auth.ok) return auth.response
    return adminError(404, 'not_found')
  } catch (err) {
    logErr('not_found', err)
    return ADMIN_ERR.server()
  }
}

export const POST_ONLY = ['POST'] as const
export const GET_ONLY = ['GET', 'HEAD'] as const
export const methodNotAllowed = (allow: readonly string[]) => async () => adminMethodNotAllowed(allow)

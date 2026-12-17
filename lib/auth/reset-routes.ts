import 'server-only'
import { after } from 'next/server'
import { DbError } from '../db.ts'
import { clientIp, padResponseTime, readJsonBody } from '../http.ts'
import { limitResetCompleteIp, limitResetRequestEmail, limitResetRequestIp } from '../rate-limit.ts'
import { ADMIN_ERR, adminError, adminJson } from './admin-http.ts'
import { normalizeLoginEmail } from './login.ts'
import {
  completePasswordReset,
  isPasswordResetAvailable,
  requestPasswordReset,
  RESET_DONE_MESSAGE,
  RESET_INVALID_MESSAGE,
  RESET_REQUEST_MESSAGE,
  RESET_UNAVAILABLE_MESSAGE,
} from './password-reset.ts'
import { isSameOriginRequest } from './request-guard.ts'

/**
 * POST /api/admin/lupa-sandi   { email }                    -> selalu 200 + pesan yang sama (bila format email benar)
 * POST /api/admin/atur-ulang   { token, baru, konfirmasi }  -> 200 / 400 (token tidak valid: satu pesan generik)
 * Log hanya label + nama kelas galat: tidak pernah email, token, atau kata sandi.
 */

function logErr(label: string, err: unknown): void {
  console.error('[admin-api]', label, 'galat:', err instanceof Error ? err.name : typeof err)
}

function tooMany(retryAfterSec: number): Response {
  return adminError(429, 'Terlalu banyak percobaan. Coba lagi beberapa menit lagi.', { 'Retry-After': String(retryAfterSec) })
}

function validEmail(v: unknown): string | null {
  if (typeof v !== 'string') return null
  const e = normalizeLoginEmail(v)
  if (e.length < 3 || e.length > 254 || /\s/.test(e) || !/^[^@]+@[^@]+$/.test(e)) return null
  return e
}

/** Durasi minimum respons permintaan reset (diratakan untuk semua kasus). */
const REQUEST_MIN_MS = 700
const REQUEST_JITTER_MS = 150

export async function forgotPasswordPost(req: Request): Promise<Response> {
  const started = Date.now()
  try {
    if (!isSameOriginRequest(req.headers)) return ADMIN_ERR.badOrigin()
    // Tanpa SMTP/APP_ORIGIN: tidak ada token yang dibuat; arahkan ke superadmin.
    if (!isPasswordResetAvailable()) return adminError(503, RESET_UNAVAILABLE_MESSAGE)
    const ip = clientIp(req)
    const ipLimit = limitResetRequestIp(ip)
    if (!ipLimit.ok) return tooMany(ipLimit.retryAfterSec)
    const body = await readJsonBody(req, 1024)
    if (!body.ok) return adminError(body.status, body.error)
    const email = validEmail(body.value.email)
    if (!email) return adminError(400, 'Masukkan alamat email yang valid.')
    const emailLimit = limitResetRequestEmail(email)
    if (!emailLimit.ok) return tooMany(emailLimit.retryAfterSec)
    try {
      const { deliver } = await requestPasswordReset(email, { ip: ip === 'unknown' ? null : ip })
      // Email dikirim SETELAH respons: waktu respons tidak bergantung pada SMTP maupun ada/tidaknya akun.
      if (deliver) {
        after(async () => {
          try {
            await deliver()
          } catch (err) {
            logErr('lupa-sandi kirim', err)
          }
        })
      }
    } catch (err) {
      if (err instanceof DbError) {
        await padResponseTime(started, REQUEST_MIN_MS, REQUEST_JITTER_MS)
        return ADMIN_ERR.unavailable()
      }
      throw err
    }
    await padResponseTime(started, REQUEST_MIN_MS, REQUEST_JITTER_MS)
    return adminJson({ ok: true, message: RESET_REQUEST_MESSAGE })
  } catch (err) {
    logErr('lupa-sandi', err)
    return ADMIN_ERR.server()
  }
}

export async function resetPasswordPost(req: Request): Promise<Response> {
  try {
    if (!isSameOriginRequest(req.headers)) return ADMIN_ERR.badOrigin()
    const ip = clientIp(req)
    const limit = limitResetCompleteIp(ip)
    if (!limit.ok) return tooMany(limit.retryAfterSec)
    const body = await readJsonBody(req, 4096)
    if (!body.ok) return adminError(body.status, body.error)
    const { token, baru, konfirmasi } = body.value
    let r
    try {
      r = await completePasswordReset(token, baru, konfirmasi, { ip: ip === 'unknown' ? null : ip })
    } catch (err) {
      if (err instanceof DbError) return ADMIN_ERR.unavailable()
      throw err
    }
    if (!r.ok) {
      if (r.code === 'invalid_token') return adminJson({ ok: false, error: RESET_INVALID_MESSAGE, code: 'invalid_token' }, 400)
      return adminJson({ ok: false, error: r.reason, field: r.field }, 400)
    }
    // Semua sesi admin ini sudah dicabut di DB (cookie lama di perangkat mana pun tidak berlaku lagi). Cookie peramban
    // ini sengaja tidak disentuh: bisa saja milik admin lain yang sedang masuk di peramban yang sama.
    return adminJson({ ok: true, message: RESET_DONE_MESSAGE })
  } catch (err) {
    logErr('atur-ulang', err)
    return ADMIN_ERR.server()
  }
}

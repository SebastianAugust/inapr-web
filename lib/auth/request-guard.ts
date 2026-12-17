/**
 * Aturan permintaan admin yang murni (tanpa I/O): dipakai proxy.ts (pemeriksaan optimistis) dan route handler
 * (pertahanan berlapis). Verifikasi sesi sungguhan tetap di lib/auth/dal.ts (requireAdmin).
 */
import { allowedOrigins } from '../http.ts'
import {
  ADMIN_FORGOT_API,
  ADMIN_FORGOT_PAGE,
  ADMIN_LOGIN_API,
  ADMIN_LOGIN_PAGE,
  ADMIN_RESET_API,
  ADMIN_RESET_PAGE_PREFIX,
  isSessionTokenFormat,
} from './constants.ts'

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

export function isMutation(method: string): boolean {
  return !SAFE_METHODS.has(method.toUpperCase())
}

type HeaderSource = { get(name: string): string | null }

/**
 * CSRF untuk mutasi admin (lebih ketat dari API publik):
 * - `Sec-Fetch-Site` bila ada HARUS `same-origin` (same-site/cross-site/none ditolak);
 * - `Origin` bila ada HARUS sama dengan APP_ORIGIN (boleh beberapa) atau header Host;
 * - minimal salah satu dari keduanya wajib ada; `Origin: null` ditolak.
 */
export function isSameOriginRequest(headers: HeaderSource, appOrigin: string | undefined = process.env.APP_ORIGIN): boolean {
  const site = headers.get('sec-fetch-site')?.trim().toLowerCase()
  if (site && site !== 'same-origin') return false
  const originHeader = headers.get('origin')?.trim()
  if (!originHeader) return site === 'same-origin'
  if (originHeader === 'null') return false
  let origin: URL
  try {
    origin = new URL(originHeader)
  } catch {
    return false
  }
  if (origin.protocol !== 'http:' && origin.protocol !== 'https:') return false
  if (allowedOrigins(appOrigin).includes(origin.origin)) return true
  const host = headers.get('host')?.trim().toLowerCase()
  return !!host && origin.host.toLowerCase() === host
}

function stripTrailingSlash(p: string): string {
  return p.length > 1 && p.endsWith('/') ? p.replace(/\/+$/, '') || '/' : p
}

export function isAdminApiPath(pathname: string): boolean {
  return pathname === '/api/admin' || pathname.startsWith('/api/admin/')
}

export function isAdminPagePath(pathname: string): boolean {
  return pathname === '/admin' || pathname.startsWith('/admin/')
}

/** Rute admin yang boleh diakses tanpa sesi. */
export function isPublicAdminPath(pathname: string): boolean {
  const p = stripTrailingSlash(pathname)
  if (p === ADMIN_LOGIN_PAGE || p === ADMIN_LOGIN_API) return true
  // R15: lupa kata sandi. Halaman atur ulang hanya satu segmen token (tanpa sub-path).
  if (p === ADMIN_FORGOT_PAGE || p === ADMIN_FORGOT_API || p === ADMIN_RESET_API) return true
  return p.startsWith(ADMIN_RESET_PAGE_PREFIX) && /^[A-Za-z0-9_-]{1,64}$/.test(p.slice(ADMIN_RESET_PAGE_PREFIX.length))
}

export type AccessDecision =
  | { action: 'next' }
  | { action: 'redirect'; location: string }
  | { action: 'json'; status: 401 | 403; error: string }

/**
 * Keputusan cepat proxy untuk /admin/** dan /api/admin/**:
 * 1. Mutasi (POST/PUT/PATCH/DELETE) tanpa asal same-origin -> 403 (juga untuk /admin/login & /api/admin/login).
 * 2. Rute publik admin (halaman & API login) -> lanjut.
 * 3. Tanpa cookie sesi berformat benar -> /admin/** redirect ke /admin/login, /api/admin/** 401 JSON.
 * Cookie berformat benar BELUM tentu sah: requireAdmin() memeriksa DB.
 */
export function decideAdminAccess(input: {
  method: string
  pathname: string
  cookieValue: string | undefined
  headers: HeaderSource
  appOrigin?: string
}): AccessDecision {
  const { method, pathname, cookieValue, headers } = input
  const api = isAdminApiPath(pathname)
  if (!api && !isAdminPagePath(pathname)) return { action: 'next' }
  if (isMutation(method) && !isSameOriginRequest(headers, input.appOrigin)) {
    return { action: 'json', status: 403, error: 'asal permintaan tidak diizinkan' }
  }
  if (isPublicAdminPath(pathname)) return { action: 'next' }
  if (isSessionTokenFormat(cookieValue)) return { action: 'next' }
  if (api) return { action: 'json', status: 401, error: 'belum masuk' }
  return { action: 'redirect', location: ADMIN_LOGIN_PAGE }
}

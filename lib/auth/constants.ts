/**
 * Konstanta autentikasi admin yang aman dipakai di mana saja (proxy, route handler, tes).
 * Tanpa `server-only` dan tanpa I/O: proxy.ts mengimpor berkas ini untuk pemeriksaan optimistis.
 */

export type AdminRole = 'superadmin' | 'pengurus'
export const ADMIN_ROLES: readonly AdminRole[] = ['superadmin', 'pengurus']

/** Sesi menganggur kedaluwarsa setelah 8 jam tanpa aktivitas. */
export const SESSION_IDLE_MS = 8 * 60 * 60 * 1000
/** Sesi mutlak kedaluwarsa 7 hari setelah dibuat, seaktif apa pun. */
export const SESSION_ABSOLUTE_MS = 7 * 24 * 60 * 60 * 1000
/** Perpanjangan kedaluwarsa menganggur ditulis ke DB paling sering sekali per 5 menit per sesi. */
export const SESSION_TOUCH_THROTTLE_MS = 5 * 60 * 1000

/** Kunci akun sementara setelah N kegagalan berturut-turut. */
export const LOCK_THRESHOLD = 5
export const LOCK_DURATION_MS = 15 * 60 * 1000

/** Token sesi = 32 byte acak, base64url tanpa padding = 43 karakter. */
export const SESSION_TOKEN_RE = /^[A-Za-z0-9_-]{43}$/

export function isProduction(env: Record<string, string | undefined> = process.env): boolean {
  return env.NODE_ENV === 'production'
}

/**
 * Nama cookie sesi. Produksi memakai awalan `__Host-` (peramban mewajibkan Secure, Path=/, tanpa Domain,
 * sehingga cookie tidak bisa ditimpa subdomain). Pengembangan (http://localhost) tanpa awalan.
 */
export function sessionCookieName(prod: boolean = isProduction()): string {
  return prod ? '__Host-inapr_admin' : 'inapr_admin'
}

export function isSessionTokenFormat(value: unknown): value is string {
  return typeof value === 'string' && SESSION_TOKEN_RE.test(value)
}

/** Halaman/endpoint admin yang boleh diakses tanpa sesi. */
export const ADMIN_LOGIN_PAGE = '/admin/login'
export const ADMIN_LOGIN_API = '/api/admin/login'
/** Lupa kata sandi (R15): halaman & API yang juga boleh diakses tanpa sesi. */
export const ADMIN_FORGOT_PAGE = '/admin/lupa-sandi'
export const ADMIN_FORGOT_API = '/api/admin/lupa-sandi'
export const ADMIN_RESET_PAGE_PREFIX = '/admin/atur-ulang/'
export const ADMIN_RESET_API = '/api/admin/atur-ulang'

/** Pesan tunggal untuk SEMUA kegagalan login (email tak ada / password salah / terkunci / nonaktif). */
export const LOGIN_FAILED_MESSAGE = 'Email atau kata sandi salah, atau akun tidak dapat masuk saat ini.'

/** R16: penyaji bukti bayar admin. CSP sandbox: isi berkas tidak bisa menjalankan skrip / memuat apa pun. */
export const UPLOAD_VIEW_PREFIX = '/admin/berkas/'
export const UPLOAD_VIEW_CSP = "sandbox; default-src 'none'"

/** Header untuk semua respons /admin dan /api/admin. */
export const ADMIN_RESPONSE_HEADERS: Readonly<Record<string, string>> = {
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "frame-ancestors 'none'",
  'Referrer-Policy': 'same-origin',
}

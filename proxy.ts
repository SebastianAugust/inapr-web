import { NextResponse, type NextRequest } from 'next/server'
import { ADMIN_RESPONSE_HEADERS, sessionCookieName, UPLOAD_VIEW_CSP, UPLOAD_VIEW_PREFIX } from '@/lib/auth/constants'
import { decideAdminAccess } from '@/lib/auth/request-guard'

/**
 * Proxy (pengganti middleware di Next 16) untuk /admin/** dan /api/admin/**.
 * HANYA pemeriksaan optimistis tanpa DB: keberadaan cookie sesi berformat benar + CSRF (Origin/Sec-Fetch-Site)
 * untuk mutasi. Verifikasi sesi sungguhan ada di requireAdmin()/requireAdminApi() (lib/auth/dal.ts).
 */
export function proxy(request: NextRequest) {
  const decision = decideAdminAccess({
    method: request.method,
    pathname: request.nextUrl.pathname,
    cookieValue: request.cookies.get(sessionCookieName())?.value,
    headers: request.headers,
  })

  let response: NextResponse
  if (decision.action === 'redirect') {
    response = NextResponse.redirect(new URL(decision.location, request.url), 307)
  } else if (decision.action === 'json') {
    response = NextResponse.json({ ok: false, error: decision.error }, { status: decision.status })
    response.headers.set('Content-Type', 'application/json; charset=utf-8')
    response.headers.set('X-Content-Type-Options', 'nosniff')
  } else {
    response = NextResponse.next()
  }
  for (const [key, value] of Object.entries(ADMIN_RESPONSE_HEADERS)) response.headers.set(key, value)
  // R16: penyaji bukti bayar memakai CSP sandbox (bukan hanya frame-ancestors); disamakan agar header mana pun yang
  // menang (proxy / next.config / route handler) nilainya sama.
  if (request.nextUrl.pathname.startsWith(UPLOAD_VIEW_PREFIX)) response.headers.set('Content-Security-Policy', UPLOAD_VIEW_CSP)
  return response
}

export const config = {
  matcher: ['/admin', '/admin/:path*', '/api/admin', '/api/admin/:path*'],
}

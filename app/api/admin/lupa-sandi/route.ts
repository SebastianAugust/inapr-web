import { methodNotAllowed, POST_ONLY } from '@/lib/auth/routes'
import { forgotPasswordPost } from '@/lib/auth/reset-routes'

// POST /api/admin/lupa-sandi — JSON { email }. Jawaban selalu sama (lihat lib/auth/password-reset.ts).
export const POST = forgotPasswordPost
const notAllowed = methodNotAllowed(POST_ONLY)
export { notAllowed as GET, notAllowed as HEAD, notAllowed as PUT, notAllowed as PATCH, notAllowed as DELETE }

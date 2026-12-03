import { loginPost, methodNotAllowed, POST_ONLY } from '@/lib/auth/routes'

// POST /api/admin/login — JSON { email, password }. Lihat docs/ADMIN-AUTH.md.
export const POST = loginPost
const notAllowed = methodNotAllowed(POST_ONLY)
export { notAllowed as GET, notAllowed as HEAD, notAllowed as PUT, notAllowed as PATCH, notAllowed as DELETE }

import { logoutPost, methodNotAllowed, POST_ONLY } from '@/lib/auth/routes'

// POST /api/admin/logout — mencabut sesi di DB dan menghapus cookie.
export const POST = logoutPost
const notAllowed = methodNotAllowed(POST_ONLY)
export { notAllowed as GET, notAllowed as HEAD, notAllowed as PUT, notAllowed as PATCH, notAllowed as DELETE }

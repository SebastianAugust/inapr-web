import { methodNotAllowed, POST_ONLY } from '@/lib/auth/routes'
import { resetPasswordPost } from '@/lib/auth/reset-routes'

// POST /api/admin/atur-ulang — JSON { token, baru, konfirmasi }. Token sekali pakai, 30 menit.
export const POST = resetPasswordPost
const notAllowed = methodNotAllowed(POST_ONLY)
export { notAllowed as GET, notAllowed as HEAD, notAllowed as PUT, notAllowed as PATCH, notAllowed as DELETE }

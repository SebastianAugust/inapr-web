import { GET_ONLY, meGet, methodNotAllowed } from '@/lib/auth/routes'

// GET /api/admin/me — { ok, admin: { nama, peran } } untuk sesi yang sah; 401 bila tidak.
export const GET = meGet
const notAllowed = methodNotAllowed(GET_ONLY)
export { notAllowed as POST, notAllowed as PUT, notAllowed as PATCH, notAllowed as DELETE }

import { membersExportGet } from '@/lib/admin/export-route'
import { GET_ONLY, methodNotAllowed } from '@/lib/auth/routes'

// GET /api/admin/members/export — CSV anggota (lihat lib/admin/export-route.ts). Metode lain 405.
export const GET = membersExportGet
const notAllowed = methodNotAllowed(GET_ONLY)
export { notAllowed as POST, notAllowed as PUT, notAllowed as PATCH, notAllowed as DELETE }

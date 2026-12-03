import { participantsExportGet } from '@/lib/admin/export-route'
import { GET_ONLY, methodNotAllowed } from '@/lib/auth/routes'

// GET /api/admin/participants/export?kegiatan=ID — CSV peserta (lihat lib/admin/export-route.ts). Metode lain 405.
export const GET = participantsExportGet
const notAllowed = methodNotAllowed(GET_ONLY)
export { notAllowed as POST, notAllowed as PUT, notAllowed as PATCH, notAllowed as DELETE }

import { getMembers, readRoute } from '@/lib/public-routes'

// GET /api/public/members — anggota aktif & tampil di publik (nama, institusi). Logika: lib/public-routes.ts.
export const { GET, OPTIONS, POST, PUT, PATCH, DELETE } = readRoute('members', getMembers)

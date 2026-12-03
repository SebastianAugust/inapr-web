import { getActivities, readRoute } from '@/lib/public-routes'

// GET /api/public/activities — katalog kegiatan terbit. Logika: lib/public-routes.ts.
export const { GET, OPTIONS, POST, PUT, PATCH, DELETE } = readRoute('activities', getActivities)

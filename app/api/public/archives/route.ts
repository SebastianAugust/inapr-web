import { getArchives, readRoute } from '@/lib/public-routes'

// GET /api/public/archives — arsip webinar. Logika: lib/public-routes.ts.
export const { GET, OPTIONS, POST, PUT, PATCH, DELETE } = readRoute('archives', getArchives)

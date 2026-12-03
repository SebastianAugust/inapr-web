import { getPublications, readRoute } from '@/lib/public-routes'

// GET /api/public/publications — publikasi terbit. Logika: lib/public-routes.ts.
export const { GET, OPTIONS, POST, PUT, PATCH, DELETE } = readRoute('publications', getPublications)

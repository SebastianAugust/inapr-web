import { getNews, readRoute } from '@/lib/public-routes'

// GET /api/public/news — berita terbit. Logika: lib/public-routes.ts.
export const { GET, OPTIONS, POST, PUT, PATCH, DELETE } = readRoute('news', getNews)

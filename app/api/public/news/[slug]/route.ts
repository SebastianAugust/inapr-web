import { getNewsItem, readRoute } from '@/lib/public-routes'

// GET /api/public/news/{slug} — detail berita terbit; slug divalidasi sebelum query. Logika: lib/public-routes.ts.
export const { GET, OPTIONS, POST, PUT, PATCH, DELETE } = readRoute<{ slug: string }>('news-item', async (_req, ctx) =>
  getNewsItem((await ctx.params).slug),
)

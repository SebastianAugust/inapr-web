import { getActivity, readRoute } from '@/lib/public-routes'

// GET /api/public/activities/{id} — detail kegiatan terbit; id divalidasi sebelum query. Logika: lib/public-routes.ts.
export const { GET, OPTIONS, POST, PUT, PATCH, DELETE } = readRoute<{ id: string }>('activity', async (_req, ctx) =>
  getActivity((await ctx.params).id),
)

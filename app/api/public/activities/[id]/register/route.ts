import { postActivityRegistration, writeRoute } from '@/lib/public-routes'

// POST /api/public/activities/{id}/register — pendaftaran peserta kegiatan. Logika: lib/public-routes.ts.
export const { GET, HEAD, OPTIONS, POST, PUT, PATCH, DELETE } = writeRoute<{ id: string }>('activity-register', async (req, ctx) =>
  postActivityRegistration(req, (await ctx.params).id),
)

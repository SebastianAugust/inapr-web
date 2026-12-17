import { uploadViewGet, uploadViewNotAllowed } from '@/lib/admin/upload-view-route'

// GET /admin/berkas/[id] — bukti bayar untuk admin (sesi wajib, diaudit). Logika: lib/admin/upload-view-route.ts.
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await ctx.params
  return uploadViewGet(req, id)
}

export const HEAD = uploadViewNotAllowed
export const POST = uploadViewNotAllowed
export const PUT = uploadViewNotAllowed
export const PATCH = uploadViewNotAllowed
export const DELETE = uploadViewNotAllowed

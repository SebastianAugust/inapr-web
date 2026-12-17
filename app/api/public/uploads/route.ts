import { writeRoute } from '@/lib/public-routes'
import { postUpload } from '@/lib/upload-routes'

// POST /api/public/uploads — unggah bukti bayar (multipart, satu berkas). Logika: lib/upload-routes.ts.
export const { GET, HEAD, OPTIONS, POST, PUT, PATCH, DELETE } = writeRoute('uploads', postUpload)

import { adminNotFound } from '@/lib/auth/routes'

// Path lain di bawah /api/admin/*: 401 tanpa sesi sah, 404 JSON bila sah (semua metode).
export {
  adminNotFound as GET,
  adminNotFound as HEAD,
  adminNotFound as POST,
  adminNotFound as PUT,
  adminNotFound as PATCH,
  adminNotFound as DELETE,
}

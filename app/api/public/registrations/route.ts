import { postRegistration, writeRoute } from '@/lib/public-routes'

// POST /api/public/registrations — pendaftaran anggota. Logika: lib/public-routes.ts.
export const { GET, HEAD, OPTIONS, POST, PUT, PATCH, DELETE } = writeRoute('registrations', postRegistration)

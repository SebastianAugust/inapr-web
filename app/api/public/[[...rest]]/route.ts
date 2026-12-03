import { ERR } from '@/lib/http'

// Path lain di bawah /api/public/* -> 404 JSON (bukan halaman HTML), untuk semua metode.
const notFound = async () => ERR.notFound()
export { notFound as GET, notFound as HEAD, notFound as OPTIONS, notFound as POST, notFound as PUT, notFound as PATCH, notFound as DELETE }

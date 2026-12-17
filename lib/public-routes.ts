import 'server-only'
import { connection } from 'next/server'
import { submitRegistration } from './registrations.ts'
import { registerForActivity } from './webinar_registrations.ts'
import {
  CACHE_DETAIL,
  CACHE_LIST,
  ERR,
  error,
  clientIp,
  isAllowedOrigin,
  json,
  methodNotAllowed,
  options,
  padResponseTime,
  readJsonBody,
  safe,
} from './http.ts'
import {
  cachedActivities,
  cachedActivity,
  cachedArchives,
  cachedMembers,
  cachedNews,
  cachedNewsItem,
  cachedPublications,
  PublicDataError,
} from './public-data.ts'
import { limitEmail, limitIp, type LimitResult } from './rate-limit.ts'
import { isHoneypotFilled, isPublicId, isSlug, validateParticipant, validateRegistration } from './validation.ts'

/**
 * Logika endpoint /api/public/* (route handler di app/api/public/** hanya meneruskan ke sini).
 * Tidak ada badan permintaan / data pribadi yang dicatat ke log.
 */

export const GET_ALLOW = ['GET', 'HEAD', 'OPTIONS'] as const
export const POST_ALLOW = ['POST', 'OPTIONS'] as const

function log(label: string, what: string): void {
  console.error('[api]', label, what)
}

/** Galat sumber data -> 503 (DB tidak terjangkau) / 500. Detail sudah dicatat lib/db tanpa data pribadi. */
function dataFailure(label: string, err: unknown): Response {
  // Melintasi batas `use cache`, kelas galat bisa hilang (produksi menyamarkan galat); anggap tidak tersedia.
  if (err instanceof PublicDataError && err.kind === 'error') {
    log(label, 'galat sumber data')
    return ERR.server()
  }
  log(label, 'sumber data tidak tersedia')
  return ERR.unavailable()
}

async function list(label: string, load: () => Promise<unknown[]>): Promise<Response> {
  try {
    const items = await load()
    return json({ items }, { cache: CACHE_LIST })
  } catch (err) {
    return dataFailure(label, err)
  }
}

export const getMembers = () => list('members', cachedMembers)
export const getArchives = () => list('archives', cachedArchives)
export const getActivities = () => list('activities', cachedActivities)
export const getNews = () => list('news', cachedNews)
export const getPublications = () => list('publications', cachedPublications)

async function detail(label: string, load: () => Promise<unknown | null>): Promise<Response> {
  try {
    const item = await load()
    return item ? json({ item }, { cache: CACHE_DETAIL }) : ERR.notFound()
  } catch (err) {
    return dataFailure(label, err)
  }
}

/** Pola id divalidasi SEBELUM query; tidak valid -> 404. */
export function getActivity(id: unknown): Promise<Response> {
  if (!isPublicId(id)) return Promise.resolve(ERR.notFound())
  return detail('activity', () => cachedActivity(id))
}

export function getNewsItem(slug: unknown): Promise<Response> {
  if (!isSlug(slug)) return Promise.resolve(ERR.notFound())
  return detail('news-item', () => cachedNewsItem(slug))
}

// ---------- POST ----------

const OK_BODY = { ok: true } as const

function tooMany(r: Extract<LimitResult, { ok: false }>): Response {
  return error(429, 'terlalu banyak percobaan, coba lagi nanti', { 'Retry-After': String(r.retryAfterSec) })
}

type Prelude = { ok: true; body: Record<string, unknown>; ip: string } | { ok: false; res: Response }

/**
 * Alasan internal tolakan/pengabaian POST ke log server (R11), agar "pendaftaran tidak masuk" bisa dilacak.
 * HANYA kode alasan + nama field dari pesan validasi; tanpa isi badan, email, nama, atau IP.
 * Klien tetap menerima jawaban yang sama seperti sebelumnya (duplikat/honeypot tetap 200 generik).
 */
function reject(label: string, reason: string): void {
  log(label, `tolak: ${reason}`)
}

/** Langkah bersama POST: asal (403) -> rate limit IP (429) -> badan JSON (415/413/400). */
async function prelude(req: Request, label: string): Promise<Prelude> {
  if (!isAllowedOrigin(req)) {
    reject(label, 'asal tidak diizinkan (403)')
    return { ok: false, res: error(403, 'asal permintaan tidak diizinkan') }
  }
  const ip = clientIp(req)
  const lim = limitIp(ip)
  if (!lim.ok) {
    reject(label, 'rate limit IP (429)')
    return { ok: false, res: tooMany(lim) }
  }
  const body = await readJsonBody(req)
  if (!body.ok) {
    reject(label, `badan tidak valid (${body.status})`)
    return { ok: false, res: error(body.status, body.error) }
  }
  return { ok: true, body: body.value, ip }
}

/** POST /api/public/registrations */
export async function postRegistration(req: Request): Promise<Response> {
  const started = Date.now()
  const L = 'registrations'
  const pre = await prelude(req, L)
  if (!pre.ok) return pre.res
  if (isHoneypotFilled(pre.body)) {
    reject(L, 'kolom jebakan (honeypot) terisi; dijawab 200 tanpa menyimpan')
    await padResponseTime(started)
    return json(OK_BODY)
  }
  const v = validateRegistration(pre.body)
  if (!v.ok) {
    reject(L, `validasi (400): ${v.error}`)
    return error(400, v.error)
  }
  const lim = limitEmail('registration', v.data.email)
  if (!lim.ok) {
    reject(L, 'rate limit email (429)')
    return tooMany(lim)
  }

  const r = await submitRegistration({ ...v.data, persetujuan_privasi: true })
  if (!r.ok) {
    if (r.code === 'invalid') {
      reject(L, 'data tidak valid di lapisan DB (400)')
      return error(400, 'data tidak valid')
    }
    if (r.code === 'invalid_upload') {
      reject(L, 'bukti_bayar_id tidak dikenal/kedaluwarsa/sudah dipakai (400)')
      return error(400, 'bukti bayar yang diunggah tidak ditemukan atau kedaluwarsa; unggah ulang berkasnya')
    }
    if (r.code === 'unavailable') {
      reject(L, 'database tidak tersedia (503)')
      return ERR.unavailable()
    }
    log(L, `gagal: ${r.code}`)
    return ERR.server()
  }
  // Email sudah ada (anggota/pendaftar lama): TIDAK disimpan, jawaban identik ke klien (anti-enumerasi). Catat di log.
  if (r.duplicate) reject(L, 'email sudah terdaftar; dijawab 200 tanpa menyimpan')
  // Baru maupun duplikat: jawaban identik, waktu respons disamakan.
  await padResponseTime(started)
  return json(OK_BODY)
}

/** POST /api/public/activities/{id}/register */
export async function postActivityRegistration(req: Request, id: unknown): Promise<Response> {
  const started = Date.now()
  if (!isPublicId(id)) return ERR.notFound()
  const L = 'activity-register'
  const pre = await prelude(req, L)
  if (!pre.ok) return pre.res
  if (isHoneypotFilled(pre.body)) {
    reject(L, 'kolom jebakan (honeypot) terisi; dijawab 200 tanpa menyimpan')
    await padResponseTime(started)
    return json(OK_BODY)
  }
  const v = validateParticipant(pre.body)
  if (!v.ok) {
    reject(L, `validasi (400): ${v.error}`)
    return error(400, v.error)
  }
  const lim = limitEmail('activity', v.data.email)
  if (!lim.ok) {
    reject(L, 'rate limit email (429)')
    return tooMany(lim)
  }

  const r = await registerForActivity(id, {
    nama: v.data.nama,
    email: v.data.email,
    institusi: v.data.institusi ?? null,
    persetujuan_privasi: true,
  })
  if (!r.ok) {
    switch (r.code) {
      case 'not_found':
        return ERR.notFound()
      case 'closed':
        return error(400, 'pendaftaran ditutup')
      case 'invalid':
        return error(400, 'data tidak valid')
      case 'unavailable':
        return ERR.unavailable()
      default:
        log('activity-register', `gagal: ${r.code}`)
        return ERR.server()
    }
  }
  await padResponseTime(started)
  return json(OK_BODY)
}

// ---------- pabrik handler (route.ts tetap tipis) ----------

type Ctx<P> = { params: Promise<P> }
type Handler<P> = (req: Request, ctx: Ctx<P>) => Promise<Response>

/** Endpoint GET: GET (+HEAD otomatis dari Next), OPTIONS 204, metode lain 405 JSON + Allow. */
export function readRoute<P = Record<string, never>>(label: string, handler: Handler<P>) {
  const notAllowed = async () => methodNotAllowed(GET_ALLOW)
  const guarded = safe(label, handler)
  return {
    // connection() DI LUAR safe(): saat `next build` ia menghentikan prerender (sinyal internal Next tidak boleh ditelan),
    // jadi GET selalu dijalankan per permintaan dan build tidak butuh MySQL. Lihat lib/public-data.ts.
    GET: async (req: Request, ctx: Ctx<P>) => {
      await connection()
      return guarded(req, ctx)
    },
    OPTIONS: async () => options(GET_ALLOW),
    POST: notAllowed,
    PUT: notAllowed,
    PATCH: notAllowed,
    DELETE: notAllowed,
  }
}

/** Endpoint POST: POST, OPTIONS 204, metode lain (termasuk GET/HEAD) 405 JSON + Allow. */
export function writeRoute<P = Record<string, never>>(label: string, handler: Handler<P>) {
  const notAllowed = async () => methodNotAllowed(POST_ALLOW)
  return {
    GET: notAllowed,
    HEAD: notAllowed,
    OPTIONS: async () => options(POST_ALLOW),
    POST: safe(label, handler),
    PUT: notAllowed,
    PATCH: notAllowed,
    DELETE: notAllowed,
  }
}

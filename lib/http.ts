/**
 * Utilitas HTTP untuk route handler /api/public/* (tanpa I/O DB; diuji di tests/api.unit.test.ts).
 *
 * - Semua respons JSON `application/json; charset=utf-8`, termasuk galat `{ ok:false, error }`.
 * - Tanpa Set-Cookie, tanpa header CORS.
 * - readJsonBody membaca badan secara streaming dan berhenti begitu melewati batas (bukan baca dulu baru cek).
 */

export const JSON_TYPE = 'application/json; charset=utf-8'

/**
 * Daftar publik: CDN/proxy boleh menyimpan 5 menit (`s-maxage`); BROWSER selalu memvalidasi ulang (`max-age=0, must-revalidate`).
 * Tanpa `stale-while-revalidate`: browser (Chrome) menerapkannya dan menyajikan salinan lama dari cache disknya sampai ±1 jam,
 * sehingga anggota yang baru disetujui tidak tampil di /anggota (terbukti di e2e R10). Deviasi dari KONTRAK-DATA.md (docs/API.md).
 */
export const CACHE_LIST = 'public, max-age=0, must-revalidate, s-maxage=300'
/** Detail: lebih pendek (status pendaftaran kegiatan bisa berubah). */
export const CACHE_DETAIL = 'public, max-age=0, must-revalidate, s-maxage=60'
export const NO_STORE = 'no-store'

export const MAX_BODY_BYTES = 10 * 1024

type HeaderMap = Record<string, string>

function baseHeaders(cache: string, extra?: HeaderMap): Headers {
  const h = new Headers({
    'Content-Type': JSON_TYPE,
    'Cache-Control': cache,
    'X-Content-Type-Options': 'nosniff',
    'X-Robots-Tag': 'noindex',
  })
  if (extra) for (const [k, v] of Object.entries(extra)) h.set(k, v)
  return h
}

export function json(body: unknown, init: { status?: number; cache?: string; headers?: HeaderMap } = {}): Response {
  return new Response(JSON.stringify(body), {
    status: init.status ?? 200,
    headers: baseHeaders(init.cache ?? NO_STORE, init.headers),
  })
}

/** Galat JSON singkat, tidak pernah di-cache. `message` tidak boleh memuat detail internal. */
export function error(status: number, message: string, headers?: HeaderMap): Response {
  return json({ ok: false, error: message }, { status, cache: NO_STORE, headers })
}

export const ERR = {
  notFound: () => error(404, 'not_found'),
  server: () => error(500, 'terjadi kesalahan server'),
  unavailable: () => error(503, 'layanan sedang tidak tersedia', { 'Retry-After': '60' }),
} as const

export function methodNotAllowed(allow: readonly string[]): Response {
  return error(405, 'metode tidak diizinkan', { Allow: allow.join(', ') })
}

/** Jawaban OPTIONS: 204 + Allow, tanpa header CORS (preflight lintas-situs tidak diizinkan). */
export function options(allow: readonly string[]): Response {
  return new Response(null, {
    status: 204,
    headers: { Allow: allow.join(', '), 'Cache-Control': NO_STORE, 'X-Robots-Tag': 'noindex' },
  })
}

// ---------- badan permintaan ----------

export type BodyResult =
  | { ok: true; value: Record<string, unknown> }
  | { ok: false; status: 400 | 413 | 415; error: string }

/** `application/json`, opsional `; charset=utf-8`. Selain itu (termasuk absen) -> false. */
export function isJsonContentType(value: string | null): boolean {
  if (!value) return false
  const [type, ...params] = value.split(';').map((s) => s.trim().toLowerCase())
  if (type !== 'application/json') return false
  for (const p of params) {
    if (p === '') continue
    const [k, v] = p.split('=').map((s) => s.trim())
    if (k === 'charset' && v.replace(/"/g, '') !== 'utf-8') return false
  }
  return true
}

/**
 * Membaca badan JSON dengan batas ukuran (streaming). Urutan cek:
 * Content-Type (415) -> Content-Length bila ada (413) -> baca chunk demi chunk, batalkan bila > batas (413)
 * -> UTF-8 valid & JSON valid (400) -> harus objek (400).
 */
export async function readJsonBody(req: Request, maxBytes = MAX_BODY_BYTES): Promise<BodyResult> {
  if (!isJsonContentType(req.headers.get('content-type'))) {
    return { ok: false, status: 415, error: 'Content-Type harus application/json' }
  }
  const declared = req.headers.get('content-length')
  if (declared !== null && /^\d+$/.test(declared) && Number(declared) > maxBytes) {
    return { ok: false, status: 413, error: 'badan permintaan terlalu besar' }
  }
  if (!req.body) return { ok: false, status: 400, error: 'badan permintaan kosong' }

  const reader = req.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > maxBytes) {
        await reader.cancel().catch(() => {})
        return { ok: false, status: 413, error: 'badan permintaan terlalu besar' }
      }
      chunks.push(value)
    }
  } catch {
    return { ok: false, status: 400, error: 'badan permintaan tidak terbaca' }
  } finally {
    reader.releaseLock()
  }
  if (total === 0) return { ok: false, status: 400, error: 'badan permintaan kosong' }

  const buf = new Uint8Array(total)
  let off = 0
  for (const c of chunks) {
    buf.set(c, off)
    off += c.byteLength
  }
  let text: string
  try {
    text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(buf)
  } catch {
    return { ok: false, status: 400, error: 'JSON tidak valid' }
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return { ok: false, status: 400, error: 'JSON tidak valid' }
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return { ok: false, status: 400, error: 'badan harus objek JSON' }
  }
  return { ok: true, value: parsed as Record<string, unknown> }
}

// ---------- asal permintaan (CSRF) ----------

function parseOrigin(value: string): URL | null {
  try {
    const u = new URL(value)
    return u.protocol === 'http:' || u.protocol === 'https:' ? u : null
  } catch {
    return null
  }
}

/** APP_ORIGIN boleh berisi beberapa origin dipisah koma (mis. https://inapr.org,https://www.inapr.org). */
export function allowedOrigins(env: string | undefined = process.env.APP_ORIGIN): string[] {
  if (!env) return []
  return env
    .split(',')
    .map((s) => parseOrigin(s.trim())?.origin)
    .filter((s): s is string => typeof s === 'string')
}

/**
 * Terima bila `Sec-Fetch-Site` ∈ {same-origin, none}, ATAU `Origin` cocok dengan APP_ORIGIN / header Host.
 * Selain itu (termasuk tanpa kedua header) -> false (403). Peramban modern selalu mengirim Origin pada POST fetch.
 */
export function isAllowedOrigin(req: Request, appOrigin: string | undefined = process.env.APP_ORIGIN): boolean {
  const site = req.headers.get('sec-fetch-site')?.trim().toLowerCase()
  if (site === 'same-origin' || site === 'none') return true
  const originHeader = req.headers.get('origin')
  if (!originHeader || originHeader === 'null') return false
  const origin = parseOrigin(originHeader)
  if (!origin) return false
  if (allowedOrigins(appOrigin).includes(origin.origin)) return true
  const host = req.headers.get('host')?.trim().toLowerCase()
  return !!host && origin.host.toLowerCase() === host
}

// ---------- IP klien ----------

/**
 * IP klien untuk rate limit. Asumsi (lihat docs/API.md):
 * - Produksi (Hostinger) berjalan di belakang reverse proxy yang MENAMBAHKAN IP koneksi ke `X-Forwarded-For`.
 *   Entri paling kanan ditambahkan proxy tepercaya; entri di kirinya bisa dipalsukan klien.
 * - TRUST_PROXY_HOPS (default 1) = jumlah proxy tepercaya; kita ambil entri ke-N dari kanan.
 * - Tanpa proxy, Next mengisi X-Forwarded-For dengan alamat soket HANYA bila header itu belum ada,
 *   jadi klien yang terhubung langsung bisa memalsukannya. Jangan buka port Node langsung ke internet.
 * - CLIENT_IP_HEADER=x-real-ip hanya dipakai bila diset eksplisit (proxy yang menimpa header itu).
 */
export function clientIp(req: Request, env: Record<string, string | undefined> = process.env): string {
  const custom = env.CLIENT_IP_HEADER?.trim().toLowerCase()
  if (custom === 'x-real-ip') {
    const v = normalizeIp(req.headers.get('x-real-ip'))
    if (v) return v
  }
  const xff = req.headers.get('x-forwarded-for')
  if (xff) {
    const parts = xff
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    const hops = Math.max(1, Math.min(10, Number.parseInt(env.TRUST_PROXY_HOPS ?? '1', 10) || 1))
    const pick = parts[Math.max(0, parts.length - hops)]
    const v = normalizeIp(pick ?? null)
    if (v) return v
  }
  return 'unknown'
}

/** Ambil bentuk IP yang wajar (IPv4/IPv6, buang port & ::ffff:), maks. 64 karakter; selain itu null. */
export function normalizeIp(value: string | null): string | null {
  if (!value) return null
  let v = value.trim().toLowerCase()
  if (v.startsWith('[')) v = v.slice(1, v.indexOf(']') > 0 ? v.indexOf(']') : undefined)
  else if (/^\d{1,3}(\.\d{1,3}){3}:\d+$/.test(v)) v = v.slice(0, v.lastIndexOf(':'))
  if (v.startsWith('::ffff:') && /^::ffff:\d{1,3}(\.\d{1,3}){3}$/.test(v)) v = v.slice(7)
  if (v.length > 64 || !/^[0-9a-f:.]+$/.test(v) || !/[0-9]/.test(v)) return null
  return v
}

// ---------- lain-lain ----------

/** Menyamakan waktu respons sukses (asli / duplikat / honeypot) agar keberadaan data tidak terbaca dari durasi. */
export async function padResponseTime(startedAt: number, minMs = 400, jitterMs = 100): Promise<void> {
  const target = minMs + Math.floor(Math.random() * jitterMs)
  const wait = target - (Date.now() - startedAt)
  if (wait > 0) await new Promise((r) => setTimeout(r, wait))
}

/** Membungkus handler: galat tak terduga -> 500 JSON generik; log hanya label & nama kelas galat (tanpa data pribadi). */
export function safe<A extends unknown[]>(label: string, fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      return await fn(...args)
    } catch (err) {
      const name = err instanceof Error ? err.name : typeof err
      console.error('[api]', label, 'galat tak terduga:', name)
      return ERR.server()
    }
  }
}

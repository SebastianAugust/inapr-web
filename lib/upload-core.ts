/**
 * Inti unggah bukti bayar (R16) — MURNI: tanpa DB, tanpa berkas, tanpa `server-only` (diuji di tests/upload.unit.test.ts).
 *
 * - Badan multipart dibaca STREAMING dengan batas (berhenti begitu melewati batas; tidak membaca penuh dulu).
 * - Parser multipart sederhana untuk tepat SATU bagian berkas bernama `berkas`. Nama berkas asli TIDAK dipakai
 *   (hanya keberadaan parameter filename yang diperiksa); Content-Type bagian dari klien diabaikan.
 * - Jenis ditentukan dari MAGIC BYTES + pemeriksaan struktur minimal (JPEG/PNG/PDF), lalu dipindai untuk penanda konten
 *   aktif sederhana (HTML/skrip; aksi PDF berbahaya). Tidak ada pemrosesan/rendering isi berkas. TIDAK ada antivirus.
 */

/** Batas ukuran berkas (kontrak landing: 2 MB). */
export const MAX_UPLOAD_BYTES = 2 * 1024 * 1024
/** Kelonggaran untuk pembatas & header multipart di atas ukuran berkas. */
export const MULTIPART_OVERHEAD_BYTES = 16 * 1024
/** Nama kolom berkas di formulir multipart. */
export const UPLOAD_FIELD = 'berkas'
/** Id unggahan: 16 byte acak, hex huruf kecil. */
export const UPLOAD_ID_RE = /^[0-9a-f]{32}$/
/** Path relatif di UPLOAD_DIR: "<2 hex>/<id>.<ext>". */
export const UPLOAD_REL_PATH_RE = /^([0-9a-f]{2})\/([0-9a-f]{32})\.(jpg|png|pdf)$/
/** Unggahan yang tidak tertaut ke pendaftaran dihapus setelah sekian jam (uploads:purge). */
export const UPLOAD_TEMP_HOURS = 24

export type UploadMime = 'image/jpeg' | 'image/png' | 'application/pdf'
export const UPLOAD_EXT: Readonly<Record<UploadMime, 'jpg' | 'png' | 'pdf'>> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'application/pdf': 'pdf',
}
export const UPLOAD_KIND_LABEL: Readonly<Record<UploadMime, string>> = {
  'image/jpeg': 'Gambar JPEG',
  'image/png': 'Gambar PNG',
  'application/pdf': 'Dokumen PDF',
}

/** "1,2 MB" / "350 KB" (untuk tampilan admin). */
export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—'
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`
}

export function isUploadId(v: unknown): v is string {
  return typeof v === 'string' && UPLOAD_ID_RE.test(v)
}

export function isUploadMime(v: unknown): v is UploadMime {
  return v === 'image/jpeg' || v === 'image/png' || v === 'application/pdf'
}

/** Path relatif penyimpanan dari id + mime (nama acak; tidak pernah dari masukan klien). */
export function uploadRelPath(id: string, mime: UploadMime): string {
  return `${id.slice(0, 2)}/${id}.${UPLOAD_EXT[mime]}`
}

/** Nama berkas aman untuk Content-Disposition (ASCII, tanpa kutip/CR/LF, dari data server saja). */
export function safeDownloadName(id: string, mime: UploadMime, registrationId?: number | null): string {
  const reg = Number.isSafeInteger(registrationId) && (registrationId as number) > 0 ? `${registrationId}-` : ''
  return `bukti-bayar-${reg}${id.slice(0, 8)}.${UPLOAD_EXT[mime]}`
}

export type Fail = { ok: false; status: 400 | 413 | 415; error: string; reason: string }

const fail = (status: Fail['status'], error: string, reason: string): Fail => ({ ok: false, status, error, reason })

export const UPLOAD_MSG = {
  notMultipart: 'Content-Type harus multipart/form-data',
  tooLarge: 'berkas terlalu besar (maks. 2 MB)',
  unreadable: 'badan permintaan tidak terbaca',
  malformed: 'formulir unggah tidak valid',
  oneFile: 'hanya satu berkas per permintaan',
  noFile: `kolom "${UPLOAD_FIELD}" berisi berkas wajib ada`,
  unknownField: 'kolom tidak dikenal',
  empty: 'berkas kosong',
  type: 'jenis berkas tidak didukung: hanya JPEG, PNG, atau PDF',
  broken: 'berkas rusak atau tidak sesuai jenisnya',
  active: 'berkas ditolak: memuat konten aktif (HTML/skrip)',
} as const

// ---------- Content-Type & badan ----------

/**
 * Batas multipart dari Content-Type `multipart/form-data; boundary=...` (RFC 2046: 1–70 karakter tertentu).
 * Selain itu null (-> 415).
 */
export function parseMultipartBoundary(contentType: string | null): string | null {
  if (!contentType) return null
  const [type, ...params] = splitParams(contentType)
  if (type.trim().toLowerCase() !== 'multipart/form-data') return null
  let boundary: string | null = null
  for (const p of params) {
    const eq = p.indexOf('=')
    if (eq < 0) continue
    const k = p.slice(0, eq).trim().toLowerCase()
    if (k !== 'boundary') continue
    if (boundary !== null) return null // ganda
    boundary = unquote(p.slice(eq + 1).trim())
  }
  if (!boundary || !/^[0-9A-Za-z'()+_,./:=? -]{0,69}[0-9A-Za-z'()+_,./:=?-]$/.test(boundary)) {
    return null
  }
  return boundary
}

export type BodyBytes = { ok: true; bytes: Buffer } | Fail

/**
 * Membaca badan dengan batas (streaming): Content-Length > batas -> 413 tanpa membaca; selama membaca, begitu total
 * melewati batas -> batalkan dan 413. Memori maksimum = batas.
 */
export async function readLimitedBody(req: Request, maxBytes: number): Promise<BodyBytes> {
  const declared = req.headers.get('content-length')
  if (declared !== null && /^\d+$/.test(declared) && Number(declared) > maxBytes) {
    return fail(413, UPLOAD_MSG.tooLarge, 'Content-Length melebihi batas')
  }
  if (!req.body) return fail(400, UPLOAD_MSG.malformed, 'badan kosong')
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
        return fail(413, UPLOAD_MSG.tooLarge, 'badan melebihi batas saat dibaca')
      }
      chunks.push(value)
    }
  } catch {
    return fail(400, UPLOAD_MSG.unreadable, 'badan tidak terbaca')
  } finally {
    reader.releaseLock()
  }
  if (total === 0) return fail(400, UPLOAD_MSG.malformed, 'badan kosong')
  return { ok: true, bytes: Buffer.concat(chunks, total) }
}

// ---------- multipart ----------

/** Pisah "a; b=1; c=\"x;y\"" menjadi ["a", "b=1", "c=\"x;y\""] dengan menghormati string berkutip. */
function splitParams(value: string): string[] {
  const out: string[] = []
  let cur = ''
  let quoted = false
  for (let i = 0; i < value.length; i++) {
    const ch = value[i]
    if (quoted) {
      cur += ch
      if (ch === '\\' && i + 1 < value.length) cur += value[++i]
      else if (ch === '"') quoted = false
    } else if (ch === '"') {
      quoted = true
      cur += ch
    } else if (ch === ';') {
      out.push(cur.trim())
      cur = ''
    } else cur += ch
  }
  out.push(cur.trim())
  return out
}

function unquote(v: string): string {
  if (v.length >= 2 && v.startsWith('"') && v.endsWith('"')) return v.slice(1, -1).replace(/\\(.)/g, '$1')
  return v
}

/** Content-Disposition bagian: harus `form-data`; kembalikan name + apakah ada filename (nilainya diabaikan). */
export function parseContentDisposition(value: string): { name: string | null; hasFilename: boolean } | null {
  const [type, ...params] = splitParams(value)
  if (type.toLowerCase() !== 'form-data') return null
  let name: string | null = null
  let hasFilename = false
  for (const p of params) {
    const eq = p.indexOf('=')
    if (eq < 0) continue
    const k = p.slice(0, eq).trim().toLowerCase()
    if (k === 'name') {
      if (name !== null) return null
      name = unquote(p.slice(eq + 1).trim())
    } else if (k === 'filename' || k === 'filename*') hasFilename = true
  }
  return { name, hasFilename }
}

const CRLF = Buffer.from('\r\n')
const MAX_PART_HEADER_BYTES = 8 * 1024
const MAX_PARTS = 10

export type ParsedFile = { ok: true; data: Buffer } | Fail

/**
 * Parser multipart/form-data untuk TEPAT satu bagian berkas `berkas`. Bagian lain (kolom teks, berkas kedua,
 * nama kolom lain) -> 400. Header bagian dibaca sebagai latin1 (tidak pernah dieksekusi / dicatat).
 */
export function parseSingleFileMultipart(body: Buffer, boundary: string, maxFileBytes = MAX_UPLOAD_BYTES): ParsedFile {
  const dash = Buffer.from(`--${boundary}`, 'latin1')
  const delim = Buffer.concat([CRLF, dash])
  let pos: number
  if (body.subarray(0, dash.length).equals(dash)) pos = dash.length
  else {
    const i = body.indexOf(delim)
    if (i < 0) return fail(400, UPLOAD_MSG.malformed, 'pembatas tidak ditemukan')
    pos = i + delim.length
  }
  const parts: { name: string | null; hasFilename: boolean; data: Buffer }[] = []
  for (;;) {
    // Setelah pembatas: "--" = penutup, selain itu harus CRLF (spasi/tab transport padding diizinkan).
    while (body[pos] === 0x20 || body[pos] === 0x09) pos++
    if (body[pos] === 0x2d && body[pos + 1] === 0x2d) break
    if (body[pos] !== 0x0d || body[pos + 1] !== 0x0a) return fail(400, UPLOAD_MSG.malformed, 'pembatas rusak')
    pos += 2
    if (parts.length >= MAX_PARTS) return fail(400, UPLOAD_MSG.oneFile, 'terlalu banyak bagian')
    const headEnd = body.indexOf('\r\n\r\n', pos, 'latin1')
    if (headEnd < 0 || headEnd - pos > MAX_PART_HEADER_BYTES) return fail(400, UPLOAD_MSG.malformed, 'header bagian rusak')
    const head = body.subarray(pos, headEnd).toString('latin1')
    const dataStart = headEnd + 4
    const end = body.indexOf(delim, dataStart)
    if (end < 0) return fail(400, UPLOAD_MSG.malformed, 'bagian tidak ditutup')
    let disposition: string | null = null
    for (const line of head.split('\r\n')) {
      const c = line.indexOf(':')
      if (c <= 0) return fail(400, UPLOAD_MSG.malformed, 'baris header bagian rusak')
      if (line.slice(0, c).trim().toLowerCase() === 'content-disposition') {
        if (disposition !== null) return fail(400, UPLOAD_MSG.malformed, 'Content-Disposition ganda')
        disposition = line.slice(c + 1).trim()
      }
    }
    if (disposition === null) return fail(400, UPLOAD_MSG.malformed, 'tanpa Content-Disposition')
    const cd = parseContentDisposition(disposition)
    if (!cd) return fail(400, UPLOAD_MSG.malformed, 'Content-Disposition tidak valid')
    parts.push({ ...cd, data: body.subarray(dataStart, end) })
    pos = end + delim.length
  }
  if (parts.length === 0) return fail(400, UPLOAD_MSG.noFile, 'tanpa bagian')
  const files = parts.filter((p) => p.hasFilename)
  if (files.length > 1) return fail(400, UPLOAD_MSG.oneFile, 'lebih dari satu berkas')
  if (parts.length > 1) return fail(400, UPLOAD_MSG.unknownField, 'ada kolom selain berkas')
  const only = parts[0]
  if (only.name !== UPLOAD_FIELD) return fail(400, UPLOAD_MSG.unknownField, 'nama kolom bukan berkas')
  if (!only.hasFilename) return fail(400, UPLOAD_MSG.noFile, 'bagian bukan berkas')
  if (only.data.length === 0) return fail(400, UPLOAD_MSG.empty, 'berkas kosong')
  if (only.data.length > maxFileBytes) return fail(413, UPLOAD_MSG.tooLarge, 'berkas melebihi batas')
  return { ok: true, data: only.data }
}

// ---------- deteksi jenis (magic bytes) ----------

export type Detected = { ok: true; mime: UploadMime } | Fail

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
const PNG_IEND = Buffer.from([0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82])

/** Penanda HTML/skrip yang tidak semestinya ada di gambar bukti bayar (polyglot sederhana). Tidak peka huruf besar. */
const ACTIVE_MARKUP = ['<script', '<html', '<!doctype', '<body', '<iframe', '<svg', '<object', '<embed', '<meta http-equiv']
/** Nama PDF yang memicu aksi/skrip (setelah #xx di-decode). Upaya terbaik: aliran terkompresi tidak diperiksa. */
const PDF_ACTIVE = /\/(?:JavaScript|JS|Launch|EmbeddedFiles?|RichMedia|XFA|SubmitForm|ImportData)(?=[\s/<>[\]()%{}]|$)/

function containsMarkup(data: Buffer): boolean {
  const text = data.toString('latin1').toLowerCase()
  return ACTIVE_MARKUP.some((m) => text.includes(m))
}

/**
 * Jenis berkas dari ISI (bukan ekstensi atau Content-Type klien):
 * - PNG: tanda tangan 8 byte, chunk pertama IHDR (panjang 13), diakhiri chunk IEND (tanpa data sesudahnya).
 * - JPEG: FF D8 FF + penanda EOI (FF D9) ada.
 * - PDF: `%PDF-1.x`/`%PDF-2.0` di awal, `%%EOF` di 2048 byte terakhir; tanpa nama aksi aktif (/JavaScript, /Launch, …).
 * Gambar juga ditolak bila memuat markup HTML/skrip (polyglot sederhana).
 */
export function detectUploadType(data: Buffer): Detected {
  if (data.length === 0) return fail(400, UPLOAD_MSG.empty, 'berkas kosong')
  if (data.length >= 8 && data.subarray(0, 8).equals(PNG_SIG)) {
    const ihdrOk = data.length >= 33 && data.readUInt32BE(8) === 13 && data.subarray(12, 16).toString('latin1') === 'IHDR'
    const iendOk = data.length >= 8 + 25 + 12 && data.subarray(data.length - 12).equals(PNG_IEND)
    if (!ihdrOk || !iendOk) return fail(415, UPLOAD_MSG.broken, 'struktur PNG tidak valid')
    if (containsMarkup(data)) return fail(415, UPLOAD_MSG.active, 'PNG memuat markup')
    return { ok: true, mime: 'image/png' }
  }
  if (data.length >= 4 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) {
    if (data.indexOf(Buffer.from([0xff, 0xd9]), 3) < 0) return fail(415, UPLOAD_MSG.broken, 'JPEG tanpa EOI')
    if (containsMarkup(data)) return fail(415, UPLOAD_MSG.active, 'JPEG memuat markup')
    return { ok: true, mime: 'image/jpeg' }
  }
  if (data.length >= 8 && data.subarray(0, 5).toString('latin1') === '%PDF-') {
    if (!/^%PDF-(?:1\.[0-7]|2\.0)/.test(data.subarray(0, 8).toString('latin1'))) {
      return fail(415, UPLOAD_MSG.broken, 'versi PDF tidak dikenal')
    }
    if (!data.subarray(Math.max(0, data.length - 2048)).toString('latin1').includes('%%EOF')) {
      return fail(415, UPLOAD_MSG.broken, 'PDF tanpa %%EOF')
    }
    const text = data.toString('latin1').replace(/#([0-9A-Fa-f]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16)))
    if (PDF_ACTIVE.test(text)) return fail(415, UPLOAD_MSG.active, 'PDF memuat aksi aktif')
    return { ok: true, mime: 'application/pdf' }
  }
  return fail(415, UPLOAD_MSG.type, 'magic bytes tidak dikenal')
}

// ---------- konfigurasi ----------

export type UploadConfig = {
  dir: string
  maxTempFiles: number
  maxTempBytes: number
  retentionDays: number | null
}

export type UploadConfigResult = { ok: true; config: UploadConfig } | { ok: false; reason: string }

function intEnv(v: string | undefined, def: number, min: number, max: number): number {
  if (v === undefined || v.trim() === '') return def
  const n = Number(v)
  return Number.isInteger(n) && n >= min && n <= max ? n : NaN
}

/**
 * Konfigurasi dari variabel lingkungan. `pathApi` disuntik (node:path) agar modul ini tetap murni.
 * - UPLOAD_DIR wajib, path ABSOLUT, tidak boleh di dalam folder aplikasi (cwd, termasuk public/) dan tidak boleh
 *   memuat folder aplikasi, bukan akar drive. Kosong = fitur unggah nonaktif.
 * - UPLOAD_MAX_TEMP_FILES (bawaan 200) dan UPLOAD_MAX_TEMP_MB (bawaan 100): kuota unggahan yang belum tertaut.
 * - UPLOAD_RETENTION_DAYS: kosong = tanpa retensi otomatis; N = berkas pendaftaran yang sudah diputuskan > N hari dihapus.
 */
export function uploadConfigFromEnv(
  env: Record<string, string | undefined>,
  cwd: string,
  pathApi: { isAbsolute(p: string): boolean; resolve(...p: string[]): string; relative(a: string, b: string): string; parse(p: string): { root: string } },
): UploadConfigResult {
  const raw = env.UPLOAD_DIR?.trim()
  if (!raw) return { ok: false, reason: 'UPLOAD_DIR kosong' }
  if (!pathApi.isAbsolute(raw)) return { ok: false, reason: 'UPLOAD_DIR harus path absolut' }
  const dir = pathApi.resolve(raw)
  const app = pathApi.resolve(cwd)
  const inside = (parent: string, child: string) => {
    const rel = pathApi.relative(parent, child)
    return rel === '' || (!rel.startsWith('..') && !pathApi.isAbsolute(rel))
  }
  if (inside(app, dir)) return { ok: false, reason: 'UPLOAD_DIR berada di dalam folder aplikasi' }
  if (inside(dir, app)) return { ok: false, reason: 'UPLOAD_DIR memuat folder aplikasi' }
  if (pathApi.parse(dir).root === dir) return { ok: false, reason: 'UPLOAD_DIR tidak boleh akar drive' }
  const maxTempFiles = intEnv(env.UPLOAD_MAX_TEMP_FILES, 200, 1, 100_000)
  const maxTempMb = intEnv(env.UPLOAD_MAX_TEMP_MB, 100, 1, 100_000)
  if (Number.isNaN(maxTempFiles)) return { ok: false, reason: 'UPLOAD_MAX_TEMP_FILES tidak valid' }
  if (Number.isNaN(maxTempMb)) return { ok: false, reason: 'UPLOAD_MAX_TEMP_MB tidak valid' }
  let retentionDays: number | null = null
  if (env.UPLOAD_RETENTION_DAYS?.trim()) {
    const n = intEnv(env.UPLOAD_RETENTION_DAYS, 0, 1, 36_500)
    if (Number.isNaN(n)) return { ok: false, reason: 'UPLOAD_RETENTION_DAYS tidak valid' }
    retentionDays = n
  }
  return { ok: true, config: { dir, maxTempFiles, maxTempBytes: maxTempMb * 1024 * 1024, retentionDays } }
}

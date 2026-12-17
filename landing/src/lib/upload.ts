/**
 * Unggah bukti bayar (R16) — inti MURNI (tanpa React, tanpa import.meta.env; diuji di tests/upload.test.ts).
 *
 * Alur dua langkah (docs/KONTRAK-DATA.md): POST /api/public/uploads (multipart, satu berkas `berkas`) →
 * `{ ok: true, id }` → POST /api/public/registrations dengan `bukti_bayar_id: id`.
 * Pemeriksaan di klien (jenis & ukuran) hanya untuk kenyamanan; server yang memutuskan (magic bytes, struktur, ukuran).
 * Nama berkas TIDAK dikirim sebagai data apa pun selain bawaan multipart dan tidak dipakai server.
 */

/** Batas ukuran berkas (sama dengan server). */
export const MAX_PROOF_BYTES = 2 * 1024 * 1024
/** Batas waktu unggah (lebih longgar dari kirim formulir: berkas sampai 2 MB di jaringan lambat). */
export const UPLOAD_TIMEOUT_MS = 30_000
/** Nilai atribut `accept` input berkas. */
export const PROOF_ACCEPT = '.jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf'

const TYPES = new Set(['image/jpeg', 'image/png', 'application/pdf'])
const EXT = /\.(jpe?g|png|pdf)$/i

export interface ProofFileLike {
  name: string
  size: number
  type: string
}

export type ProofFileError = 'empty' | 'tooLarge' | 'type'

/** Pemeriksaan awal di klien: jenis dari tipe peramban ATAU ekstensi (tipe bisa kosong di sebagian peramban), ukuran ≤ 2 MB. */
export function validateProofFile(file: ProofFileLike): ProofFileError | null {
  if (file.size <= 0) return 'empty'
  if (file.size > MAX_PROOF_BYTES) return 'tooLarge'
  const typeOk = TYPES.has(file.type.toLowerCase())
  const extOk = EXT.test(file.name)
  if (file.type ? !typeOk : !extOk) return 'type'
  return null
}

/**
 * Hasil unggah untuk UI. Satu-satunya sukses: 2xx + `{ ok: true, id: <32 hex> }`.
 * - 413 → tooLarge; 415 → type (jenis/isi berkas ditolak server); 400/422 + error → rejected(pesan);
 * - 429 → rate; 503 JSON → disabled (unggah belum tersedia / penuh / DB mati: kirim tanpa berkas atau pakai tautan);
 * - 403/500 JSON → error; selain itu (404/405/HTML/jaringan/timeout) → unavailable.
 */
export type UploadResult =
  | { status: 'ok'; id: string }
  | { status: 'tooLarge' }
  | { status: 'type' }
  | { status: 'rejected'; message: string }
  | { status: 'rate' }
  | { status: 'disabled' }
  | { status: 'error' }
  | { status: 'unavailable' }

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

export const UPLOAD_ID_RE = /^[0-9a-f]{32}$/

export function interpretUploadResponse(status: number, json: unknown): UploadResult {
  const reply = isRecord(json) ? json : null
  if (status >= 200 && status < 300) {
    return reply?.ok === true && typeof reply.id === 'string' && UPLOAD_ID_RE.test(reply.id)
      ? { status: 'ok', id: reply.id }
      : { status: 'unavailable' }
  }
  if (!reply) return { status: 'unavailable' }
  if (status === 413) return { status: 'tooLarge' }
  if (status === 415) return { status: 'type' }
  if (status === 429) return { status: 'rate' }
  if (status === 503) return { status: 'disabled' }
  if (status === 400 || status === 422) {
    const message = typeof reply.error === 'string' ? reply.error.replace(/\s+/g, ' ').trim().slice(0, 200) : ''
    return { status: 'rejected', message }
  }
  if (status === 403 || status === 500) return { status: 'error' }
  return { status: 'unavailable' }
}

/** "350 KB" / "1,2 MB" (desimal koma untuk id, titik untuk en). */
export function formatProofSize(bytes: number, lang: 'id' | 'en' = 'id'): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  const mb = (bytes / (1024 * 1024)).toFixed(1)
  return `${lang === 'id' ? mb.replace('.', ',') : mb} MB`
}

export interface UploadOptions {
  fetchImpl?: typeof fetch
  timeoutMs?: number
}

/** POST multipart ke `url` dengan satu berkas di kolom `berkas`. Tidak pernah melempar; tanpa log isi/nama berkas. */
export async function uploadProofTo(url: string, file: Blob & { name?: string }, options: UploadOptions = {}): Promise<UploadResult> {
  const doFetch = options.fetchImpl ?? fetch
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? UPLOAD_TIMEOUT_MS)
  try {
    const form = new FormData()
    form.append('berkas', file, file.name || 'bukti')
    const response = await doFetch(url, {
      method: 'POST',
      headers: { Accept: 'application/json' },
      body: form,
      credentials: 'same-origin',
      signal: controller.signal,
    })
    let json: unknown = null
    try {
      json = await response.json()
    } catch {
      json = null
    }
    return interpretUploadResponse(response.status, json)
  } catch {
    return { status: 'unavailable' }
  } finally {
    clearTimeout(timer)
  }
}

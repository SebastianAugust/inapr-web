/**
 * Hash password admin dengan scrypt (node:crypto), tanpa dependency.
 *
 * Format tersimpan: `scrypt$N$r$p$salt_b64$hash_b64` (base64 standar tanpa padding).
 *
 * Parameter (lihat docs/ADMIN-AUTH.md & docs/log/R6.md):
 * - N=2^15, r=8, p=1 -> memori ±128·N·r = 32 MiB per hash, ±50–150 ms di CPU biasa.
 *   OWASP menyarankan N=2^17 (128 MiB); itu terlalu berat untuk shared hosting (batas memori proses
 *   sering 512 MiB–1 GiB) bila beberapa login berjalan bersamaan. 2^15 masih jauh di atas minimum OWASP
 *   untuk scrypt (N=2^13..2^16 dengan r=8) dan tetap aman dengan password ≥ 12 karakter.
 * - maxmem 64 MiB: default Node (32 MiB) PAS di bawah kebutuhan N=2^15,r=8 (128·r·(N+2) + 128·r·p),
 *   jadi harus dinaikkan; 64 MiB memberi ruang tanpa mengizinkan parameter liar.
 * - Paling banyak 2 hash berjalan bersamaan per proses (antrean), jadi puncak memori scrypt ±64 MiB.
 *
 * Berkas ini sengaja TANPA `server-only` agar skrip CLI (scripts/create-admin.mjs) bisa mengimpornya.
 * Jangan diimpor dari komponen klien.
 */
import { randomBytes, scrypt as scryptCb, timingSafeEqual, type ScryptOptions } from 'node:crypto'
import { COMMON_PASSWORDS } from './common-passwords.ts'

export const SCRYPT_PARAMS = { N: 2 ** 15, r: 8, p: 1 } as const
export const SALT_BYTES = 16
export const KEY_BYTES = 32
export const SCRYPT_MAXMEM = 64 * 1024 * 1024

export const PASSWORD_MIN_LENGTH = 12
/** Batas atas mencegah input raksasa (scrypt memproses seluruh password). */
export const PASSWORD_MAX_LENGTH = 256

const MAX_CONCURRENT = 2
let running = 0
const waiting: Array<() => void> = []

async function withSlot<T>(fn: () => Promise<T>): Promise<T> {
  if (running >= MAX_CONCURRENT) await new Promise<void>((resolve) => waiting.push(resolve))
  running++
  try {
    return await fn()
  } finally {
    running--
    const next = waiting.shift()
    if (next) next()
  }
}

function scrypt(password: string, salt: Buffer, keylen: number, opts: ScryptOptions): Promise<Buffer> {
  return withSlot(
    () =>
      new Promise<Buffer>((resolve, reject) => {
        scryptCb(password.normalize('NFKC'), salt, keylen, opts, (err, key) => (err ? reject(err) : resolve(key)))
      }),
  )
}

const b64 = (buf: Buffer) => buf.toString('base64').replace(/=+$/, '')
const B64_RE = /^[A-Za-z0-9+/]+$/

type Parsed = { N: number; r: number; p: number; salt: Buffer; hash: Buffer }

/** Mengurai string tersimpan; null bila format/parameter di luar batas wajar (mencegah DoS dari nilai DB rusak). */
export function parseHash(stored: string): Parsed | null {
  if (typeof stored !== 'string' || stored.length > 512) return null
  const parts = stored.split('$')
  if (parts.length !== 6 || parts[0] !== 'scrypt') return null
  const [N, r, p] = parts.slice(1, 4).map((s) => (/^\d{1,8}$/.test(s) ? Number(s) : NaN))
  if (![N, r, p].every(Number.isInteger)) return null
  if (N < 2 ** 10 || N > 2 ** 16 || (N & (N - 1)) !== 0) return null
  if (r < 1 || r > 16 || p < 1 || p > 4) return null
  if (128 * N * r * p > SCRYPT_MAXMEM - 1024 * 1024) return null
  if (!B64_RE.test(parts[4]) || !B64_RE.test(parts[5])) return null
  const salt = Buffer.from(parts[4], 'base64')
  const hash = Buffer.from(parts[5], 'base64')
  if (salt.length < 16 || salt.length > 64 || hash.length < 16 || hash.length > 64) return null
  return { N, r, p, salt, hash }
}

export async function hashPassword(password: string): Promise<string> {
  if (typeof password !== 'string' || password.length === 0 || password.length > PASSWORD_MAX_LENGTH * 4) {
    throw new TypeError('password tidak valid')
  }
  const salt = randomBytes(SALT_BYTES)
  const { N, r, p } = SCRYPT_PARAMS
  const key = await scrypt(password, salt, KEY_BYTES, { N, r, p, maxmem: SCRYPT_MAXMEM })
  return `scrypt$${N}$${r}$${p}$${b64(salt)}$${b64(key)}`
}

/** true bila password cocok. Format rusak -> false (tanpa melempar). Perbandingan waktu-konstan. */
export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  if (typeof password !== 'string' || password.length > PASSWORD_MAX_LENGTH * 4) return false
  const parsed = parseHash(stored)
  if (!parsed) return false
  const { N, r, p, salt, hash } = parsed
  let key: Buffer
  try {
    key = await scrypt(password, salt, hash.length, { N, r, p, maxmem: SCRYPT_MAXMEM })
  } catch {
    return false
  }
  return key.length === hash.length && timingSafeEqual(key, hash)
}

/** true bila hash tersimpan memakai parameter/format selain yang berlaku sekarang (perlu di-hash ulang saat login sukses). */
export function needsRehash(stored: string): boolean {
  const parsed = parseHash(stored)
  if (!parsed) return true
  return (
    parsed.N !== SCRYPT_PARAMS.N ||
    parsed.r !== SCRYPT_PARAMS.r ||
    parsed.p !== SCRYPT_PARAMS.p ||
    parsed.salt.length !== SALT_BYTES ||
    parsed.hash.length !== KEY_BYTES
  )
}

let dummyHash: Promise<string> | null = null
/**
 * Hash dummy (password acak, sekali per proses) untuk email yang tidak terdaftar:
 * waktu respons login sama dengan saat memverifikasi password akun nyata.
 */
export function getDummyHash(): Promise<string> {
  if (!dummyHash) dummyHash = hashPassword(randomBytes(24).toString('base64'))
  return dummyHash
}

// ---------- kebijakan kekuatan ----------

export type StrengthResult = { ok: true } | { ok: false; reason: string }

const WEAK_BASES = [
  'password',
  'passw0rd',
  'p@ssw0rd',
  'admin',
  'administrator',
  'superadmin',
  'inapr',
  'qwerty',
  'qwertyuiop',
  'indonesia',
  'katasandi',
  'rahasia',
  'bismillah',
  'welcome',
  'letmein',
  'changeme',
]

/**
 * Menolak password lemah: < 12 karakter, > 256 karakter, ada di daftar password umum, hanya kata umum + angka/simbol,
 * terlalu sedikit karakter berbeda, atau memuat email/nama pemilik.
 */
export function checkPasswordStrength(password: string, context: { email?: string; nama?: string } = {}): StrengthResult {
  if (typeof password !== 'string') return { ok: false, reason: 'Kata sandi wajib diisi.' }
  const length = [...password].length
  if (length < PASSWORD_MIN_LENGTH) return { ok: false, reason: `Kata sandi minimal ${PASSWORD_MIN_LENGTH} karakter.` }
  if (length > PASSWORD_MAX_LENGTH) return { ok: false, reason: `Kata sandi maksimal ${PASSWORD_MAX_LENGTH} karakter.` }
  const lower = password.toLowerCase().normalize('NFKC')
  const compact = lower.replace(/\s+/g, '')
  if (COMMON_PASSWORDS.has(lower) || COMMON_PASSWORDS.has(compact)) {
    return { ok: false, reason: 'Kata sandi terlalu umum. Pilih kata sandi lain.' }
  }
  const core = compact.replace(/[^a-z@0]+$/g, '').replace(/^[^a-z@0]+/g, '')
  if (WEAK_BASES.some((w) => core === w || core.replace(/\d+$/, '') === w)) {
    return { ok: false, reason: 'Kata sandi terlalu umum. Pilih kata sandi lain.' }
  }
  if (new Set([...password]).size < 5) {
    return { ok: false, reason: 'Kata sandi terlalu berulang. Gunakan lebih banyak karakter berbeda.' }
  }
  const local = context.email?.toLowerCase().split('@')[0] ?? ''
  if (local.length >= 4 && compact.includes(local)) {
    return { ok: false, reason: 'Kata sandi tidak boleh memuat alamat email.' }
  }
  const nameParts = (context.nama ?? '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((s) => s.length >= 4)
  if (nameParts.some((n) => compact.includes(n))) {
    return { ok: false, reason: 'Kata sandi tidak boleh memuat nama.' }
  }
  return { ok: true }
}

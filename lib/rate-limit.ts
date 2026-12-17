/**
 * Rate limit di memori proses, jendela geser (sliding log) + pembersihan berkala.
 *
 * KETERBATASAN (dicatat di docs/API.md):
 * - Hilang saat proses restart/deploy.
 * - Tidak dibagi antar-proses/instance: dengan N proses Node, batas efektif bisa N kali lipat.
 * - Memori dibatasi `maxKeys`; bila penuh, kunci tertua dibuang (serangan dengan sangat banyak IP bisa
 *   mendorong kunci lain keluar). Untuk beban lebih besar: pindahkan ke tabel MySQL / Redis.
 *
 * Kunci email di-hash (SHA-256) agar alamat email tidak tersimpan mentah di memori.
 */
import { createHash } from 'node:crypto'

export type Rule = { limit: number; windowMs: number }
export type LimitResult = { ok: true } | { ok: false; retryAfterSec: number }

type Options = { maxKeys?: number; cleanupMs?: number }

export class SlidingWindowLimiter {
  private hits = new Map<string, number[]>()
  private readonly maxKeys: number
  private readonly maxWindow: number
  private timer: ReturnType<typeof setInterval> | null = null
  private readonly rules: readonly Rule[]

  constructor(rules: readonly Rule[], opts: Options = {}) {
    this.rules = rules
    if (rules.length === 0) throw new Error('rate limit: minimal satu aturan')
    this.maxKeys = opts.maxKeys ?? 50_000
    this.maxWindow = Math.max(...rules.map((r) => r.windowMs))
    const cleanupMs = opts.cleanupMs ?? 60_000
    if (cleanupMs > 0) {
      this.timer = setInterval(() => this.cleanup(), cleanupMs)
      // Jangan menahan proses tetap hidup (skrip/tes).
      if (typeof this.timer === 'object' && this.timer && 'unref' in this.timer) this.timer.unref()
    }
  }

  /**
   * Mencatat satu percobaan untuk `key` bila semua aturan masih di bawah batas.
   * Percobaan yang ditolak TIDAK dicatat (klien yang menunggu Retry-After pasti bisa mencoba lagi).
   */
  hit(key: string, now: number = Date.now()): LimitResult {
    const list = this.prune(key, now)
    let retryAfterMs = 0
    for (const rule of this.rules) {
      const since = now - rule.windowMs
      // list terurut naik; hitung yang masih di dalam jendela aturan ini.
      let first = 0
      while (first < list.length && list[first] <= since) first++
      const count = list.length - first
      if (count >= rule.limit) {
        // Slot berikutnya kosong saat entri tertua yang relevan keluar jendela.
        const oldest = list[list.length - rule.limit]
        retryAfterMs = Math.max(retryAfterMs, oldest + rule.windowMs - now)
      }
    }
    if (retryAfterMs > 0) return { ok: false, retryAfterSec: Math.max(1, Math.ceil(retryAfterMs / 1000)) }
    list.push(now)
    // Simpan hanya sebanyak batas terbesar (cukup untuk semua aturan).
    const keep = Math.max(...this.rules.map((r) => r.limit))
    if (list.length > keep) list.splice(0, list.length - keep)
    this.store(key, list)
    return { ok: true }
  }

  /** Jumlah kunci yang dilacak (untuk tes). */
  get size(): number {
    return this.hits.size
  }

  /** Buang entri yang sudah keluar dari jendela terpanjang. */
  cleanup(now: number = Date.now()): void {
    const since = now - this.maxWindow
    for (const [key, list] of this.hits) {
      if (list.length === 0 || list[list.length - 1] <= since) this.hits.delete(key)
    }
  }

  reset(): void {
    this.hits.clear()
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  private prune(key: string, now: number): number[] {
    const list = this.hits.get(key)
    if (!list) return []
    const since = now - this.maxWindow
    let i = 0
    while (i < list.length && list[i] <= since) i++
    if (i > 0) list.splice(0, i)
    return list
  }

  private store(key: string, list: number[]): void {
    if (!this.hits.has(key) && this.hits.size >= this.maxKeys) {
      this.cleanup()
      // Masih penuh: buang kunci tertua (urutan sisip Map).
      while (this.hits.size >= this.maxKeys) {
        const oldest = this.hits.keys().next().value
        if (oldest === undefined) break
        this.hits.delete(oldest)
      }
    }
    // Sisip ulang agar kunci aktif berada di akhir urutan Map (mendekati LRU).
    this.hits.delete(key)
    this.hits.set(key, list)
  }
}

export function hashKey(value: string): string {
  return createHash('sha256').update(value).digest('hex').slice(0, 32)
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE

/** Batas POST publik (dibagi kedua endpoint POST). */
export const IP_RULES: readonly Rule[] = [
  { limit: 5, windowMs: MINUTE },
  { limit: 30, windowMs: HOUR },
]
export const EMAIL_RULES: readonly Rule[] = [{ limit: 3, windowMs: HOUR }]

type Limiters = { ip: SlidingWindowLimiter; email: SlidingWindowLimiter }
const g = globalThis as typeof globalThis & { __inaprRateLimiters?: Limiters }

/** Satu set limiter per proses (bertahan saat HMR di dev). */
export function limiters(): Limiters {
  if (!g.__inaprRateLimiters) {
    g.__inaprRateLimiters = {
      ip: new SlidingWindowLimiter(IP_RULES),
      email: new SlidingWindowLimiter(EMAIL_RULES),
    }
  }
  return g.__inaprRateLimiters
}

/** Percobaan POST per IP klien. */
export function limitIp(ip: string, now?: number): LimitResult {
  return limiters().ip.hit(`ip:${ip}`, now)
}

/** Percobaan per email (sudah dinormalisasi) untuk satu jenis formulir. */
export function limitEmail(scope: 'registration' | 'activity', email: string, now?: number): LimitResult {
  return limiters().email.hit(`${scope}:${hashKey(email)}`, now)
}

// ---------- login admin (R6) ----------

/** Login admin per IP: 20 / 15 menit dan 100 / jam (kunci akun 5x gagal tetap berlaku per akun). */
export const LOGIN_IP_RULES: readonly Rule[] = [
  { limit: 20, windowMs: 15 * MINUTE },
  { limit: 100, windowMs: HOUR },
]
/** Login admin per email (di-hash): 10 / 15 menit, juga untuk email yang tidak terdaftar. */
export const LOGIN_EMAIL_RULES: readonly Rule[] = [{ limit: 10, windowMs: 15 * MINUTE }]

type LoginLimiters = { ip: SlidingWindowLimiter; email: SlidingWindowLimiter }
const gl = globalThis as typeof globalThis & { __inaprLoginLimiters?: LoginLimiters }

export function loginLimiters(): LoginLimiters {
  if (!gl.__inaprLoginLimiters) {
    gl.__inaprLoginLimiters = {
      ip: new SlidingWindowLimiter(LOGIN_IP_RULES),
      email: new SlidingWindowLimiter(LOGIN_EMAIL_RULES, { maxKeys: 20_000 }),
    }
  }
  return gl.__inaprLoginLimiters
}

export function limitLoginIp(ip: string, now?: number): LimitResult {
  return loginLimiters().ip.hit(`login-ip:${ip}`, now)
}

export function limitLoginEmail(email: string, now?: number): LimitResult {
  return loginLimiters().email.hit(`login-email:${hashKey(email)}`, now)
}

// ---------- ganti kata sandi sendiri (R7) ----------

/** Percobaan ganti kata sandi per admin (verifikasi kata sandi lama): 5 / 15 menit. */
export const PASSWORD_CHANGE_RULES: readonly Rule[] = [{ limit: 5, windowMs: 15 * MINUTE }]

const gp = globalThis as typeof globalThis & { __inaprPasswordChangeLimiter?: SlidingWindowLimiter }

export function limitPasswordChange(adminId: number, now?: number): LimitResult {
  if (!gp.__inaprPasswordChangeLimiter) gp.__inaprPasswordChangeLimiter = new SlidingWindowLimiter(PASSWORD_CHANGE_RULES, { maxKeys: 5_000 })
  return gp.__inaprPasswordChangeLimiter.hit(`pw:${adminId}`, now)
}

// ---------- lupa kata sandi admin (R15) ----------

/** Permintaan tautan reset per IP: 5 / 15 menit dan 20 / jam. */
export const RESET_REQUEST_IP_RULES: readonly Rule[] = [
  { limit: 5, windowMs: 15 * MINUTE },
  { limit: 20, windowMs: HOUR },
]
/** Permintaan tautan reset per email (di-hash; juga email tak dikenal): 3 / jam. */
export const RESET_REQUEST_EMAIL_RULES: readonly Rule[] = [{ limit: 3, windowMs: HOUR }]
/** Percobaan menyelesaikan reset (kirim token + kata sandi baru) per IP: 10 / 15 menit. */
export const RESET_COMPLETE_IP_RULES: readonly Rule[] = [{ limit: 10, windowMs: 15 * MINUTE }]

type ResetLimiters = { ip: SlidingWindowLimiter; email: SlidingWindowLimiter; complete: SlidingWindowLimiter }
const gr = globalThis as typeof globalThis & { __inaprResetLimiters?: ResetLimiters }

export function resetLimiters(): ResetLimiters {
  if (!gr.__inaprResetLimiters) {
    gr.__inaprResetLimiters = {
      ip: new SlidingWindowLimiter(RESET_REQUEST_IP_RULES),
      email: new SlidingWindowLimiter(RESET_REQUEST_EMAIL_RULES, { maxKeys: 20_000 }),
      complete: new SlidingWindowLimiter(RESET_COMPLETE_IP_RULES),
    }
  }
  return gr.__inaprResetLimiters
}

export function limitResetRequestIp(ip: string, now?: number): LimitResult {
  return resetLimiters().ip.hit(`reset-ip:${ip}`, now)
}

export function limitResetRequestEmail(email: string, now?: number): LimitResult {
  return resetLimiters().email.hit(`reset-email:${hashKey(email)}`, now)
}

export function limitResetCompleteIp(ip: string, now?: number): LimitResult {
  return resetLimiters().complete.hit(`reset-done:${ip}`, now)
}

// ---------- unggah bukti bayar (R16) ----------

/**
 * Unggahan publik per IP: 2 / menit dan 5 / jam (lebih ketat dari POST pendaftaran, 5 / menit + 30 / jam).
 * Dihitung setelah cek asal dan sebelum badan dibaca; unggahan yang ditolak validasi tetap dihitung.
 */
export const UPLOAD_IP_RULES: readonly Rule[] = [
  { limit: 2, windowMs: MINUTE },
  { limit: 5, windowMs: HOUR },
]

const gu = globalThis as typeof globalThis & { __inaprUploadLimiter?: SlidingWindowLimiter }

export function limitUploadIp(ip: string, now?: number): LimitResult {
  if (!gu.__inaprUploadLimiter) gu.__inaprUploadLimiter = new SlidingWindowLimiter(UPLOAD_IP_RULES)
  return gu.__inaprUploadLimiter.hit(`upload-ip:${ip}`, now)
}

/**
 * Aturan bisnis murni (tanpa I/O; diuji di tests/unit.test.ts).
 * - Pola nomor (BR-21 member, BR-24/FR-013 invoice): token [TAHUN] dan [NOMOR].
 * - Transisi status invoice.
 * - Tahun/tanggal berjalan menurut WIB (UTC+7), zona operasional INAPR.
 */

export const NUMBER_PAD = 3
const PATTERN_LITERAL = /^[A-Za-z0-9._/-]*$/
const TOKEN_RE = /\[[^\]]*\]/g

/** Pola valid: 1–100 karakter, tepat satu [NOMOR], [TAHUN] opsional, selain token hanya A-Z a-z 0-9 . _ / - */
export function validatePattern(pola: unknown): pola is string {
  if (typeof pola !== 'string' || pola.length === 0 || pola.length > 100) return false
  const tokens = pola.match(TOKEN_RE) ?? []
  if (tokens.some((t) => t !== '[TAHUN]' && t !== '[NOMOR]')) return false
  if (tokens.filter((t) => t === '[NOMOR]').length !== 1) return false
  if (tokens.filter((t) => t === '[TAHUN]').length > 1) return false
  return PATTERN_LITERAL.test(pola.replace(TOKEN_RE, ''))
}

/**
 * Format nomor dari pola. [NOMOR] diberi padding nol minimal `pad` digit (angka lebih besar tidak dipotong).
 * Melempar bila pola/tahun/nomor tidak valid: tidak ada fallback diam-diam.
 */
export function formatNumberPattern(pola: string, tahun: number, nomor: number, pad = NUMBER_PAD): string {
  if (!validatePattern(pola)) throw new Error('pola nomor tidak valid')
  if (!Number.isInteger(tahun) || tahun < 1900 || tahun > 9999) throw new Error('tahun tidak valid')
  if (!Number.isSafeInteger(nomor) || nomor < 1) throw new Error('nomor tidak valid')
  return pola.replace('[TAHUN]', String(tahun)).replace('[NOMOR]', String(nomor).padStart(pad, '0'))
}

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000

export function currentYearWIB(now: Date = new Date()): number {
  return new Date(now.getTime() + WIB_OFFSET_MS).getUTCFullYear()
}

export function todayWIB(now: Date = new Date()): string {
  return new Date(now.getTime() + WIB_OFFSET_MS).toISOString().slice(0, 10)
}

// ---------- invoice ----------

export const INVOICE_STATUSES = ['Pending', 'Paid', 'Failed'] as const
export type InvoiceStatus = (typeof INVOICE_STATUSES)[number]

/**
 * Transisi yang diizinkan:
 *   Pending -> Paid | Failed
 *   Failed  -> Pending | Paid   (pembayaran ulang / konfirmasi terlambat)
 *   Paid    -> Pending | Failed hanya superadmin (koreksi)
 * Status sama -> tidak diizinkan (tidak ada perubahan).
 */
export function canTransitionInvoice(from: InvoiceStatus, to: InvoiceStatus, opts: { superadmin?: boolean } = {}): boolean {
  if (from === to) return false
  if (from === 'Pending') return to === 'Paid' || to === 'Failed'
  if (from === 'Failed') return to === 'Pending' || to === 'Paid'
  return opts.superadmin === true
}

const AMOUNT_RE = /^(\d{1,10})(?:\.(\d{1,2}))?$/

/** Jumlah uang > 0, maks. 10 digit bulat + 2 desimal (DECIMAL(12,2)). Hasil string 'N.NN' atau null bila tidak valid. */
export function parseAmount(v: unknown): string | null {
  let s: string
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) return null
    s = String(v)
  } else if (typeof v === 'string') {
    s = v.trim()
  } else {
    return null
  }
  const m = AMOUNT_RE.exec(s)
  if (!m) return null
  const whole = m[1].replace(/^0+(?=\d)/, '')
  const frac = (m[2] ?? '').padEnd(2, '0')
  if (/^0+$/.test(whole) && /^0+$/.test(frac)) return null
  return `${whole}.${frac}`
}

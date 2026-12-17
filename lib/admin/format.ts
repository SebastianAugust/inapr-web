/**
 * Format tampilan panel admin (murni; diuji di tests/admin.unit.test.ts).
 * Semua nilai dirender React sebagai TEKS (di-escape); fungsi di sini tidak pernah menghasilkan HTML.
 */
import { isHttpUrl } from '../normalize.ts'

const DATE_TIME = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
})

const DATE_ONLY = new Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta', day: '2-digit', month: 'short', year: 'numeric' })

/** Tanggal-waktu WIB, mis. "03 Des 2026 10.15 WIB". null -> "—". */
export function formatDateTime(d: Date | string | null | undefined): string {
  if (!d) return '—'
  const date = d instanceof Date ? d : new Date(d)
  if (Number.isNaN(date.getTime())) return '—'
  return `${DATE_TIME.format(date)} WIB`
}

export function formatDate(d: Date | string | null | undefined): string {
  if (!d) return '—'
  const date = d instanceof Date ? d : new Date(d)
  if (Number.isNaN(date.getTime())) return '—'
  return DATE_ONLY.format(date)
}

/** ISO untuk atribut <time dateTime>. */
export function isoOrUndefined(d: Date | string | null | undefined): string | undefined {
  if (!d) return undefined
  const date = d instanceof Date ? d : new Date(d)
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString()
}

/** Tautan eksternal hanya http(s); selain itu null (ditampilkan sebagai teks biasa, tidak bisa diklik). */
export function safeHttpUrl(v: string | null | undefined): string | null {
  if (typeof v !== 'string') return null
  const s = v.trim()
  return isHttpUrl(s, 2000) ? s : null
}

export function formatNumber(n: number): string {
  return new Intl.NumberFormat('id-ID').format(n)
}

export const MEMBER_STATUS_LABEL: Record<string, string> = {
  Pending: 'Menunggu',
  Active: 'Aktif',
  Inactive: 'Nonaktif',
  Rejected: 'Ditolak',
}

export const REGISTRATION_STATUS_LABEL: Record<string, string> = {
  Pending: 'Menunggu',
  Approved: 'Disetujui',
  Rejected: 'Ditolak',
}

export function pageCount(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / pageSize))
}

export const INVOICE_STATUS_LABEL: Record<string, string> = {
  Pending: 'Pending (belum dibayar)',
  Paid: 'Paid (lunas)',
  Failed: 'Failed (gagal)',
}

/** Jumlah DECIMAL (string 'N.NN') -> "Rp 150.000,00". Tidak lewat float untuk nilai > 2^53 (tidak mungkin: maks. 12 digit). */
export function formatRupiah(jumlah: string | number): string {
  const n = typeof jumlah === 'number' ? jumlah : Number(jumlah)
  if (!Number.isFinite(n)) return String(jumlah)
  return new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', minimumFractionDigits: 2 }).format(n)
}

/** Tanggal kalender 'YYYY-MM-DD' (kolom DATE) -> "03 Des 2026"; rentang bila selesai berbeda. */
export function formatDateRange(tanggal: string | null | undefined, selesai?: string | null): string {
  if (!tanggal) return '—'
  const a = formatDate(tanggal)
  return selesai && selesai !== tanggal ? `${a} – ${formatDate(selesai)}` : a
}

/** Paragraf pratinjau dari teks biasa: baris kosong = paragraf baru; baris tunggal dipertahankan (CSS pre-line). */
export function toParagraphs(text: string | null | undefined): string[] {
  if (!text) return []
  return text
    .replace(/\r\n?/g, '\n')
    .split(/\n[ \t]*\n+/)
    .map((p) => p.trim())
    .filter((p) => p.length > 0)
}

/** Antrean email (R15). */
export const EMAIL_STATUS_LABEL: Record<string, string> = {
  pending: 'Menunggu',
  sent: 'Terkirim',
  failed: 'Gagal',
}

export const EMAIL_KIND_LABEL: Record<string, string> = {
  member_approved: 'Anggota disetujui',
  member_rejected: 'Pendaftaran ditolak',
}

/**
 * Inti server action admin yang murni (tanpa Next/DB; diuji di tests/admin.unit.test.ts).
 * Integrasi Next (cookies, headers, redirect, updateTag) ada di lib/admin/server.ts.
 */
import type { AdminRole } from '../auth/constants.ts'

/** Bentuk state untuk useActionState. Tidak pernah memuat data pribadi selain yang memang ditampilkan. */
export type ActionState = {
  status: 'idle' | 'ok' | 'error'
  message: string
  fieldErrors?: Record<string, string>
  /** Nilai formulir terakhir (agar input tidak hilang saat galat validasi). Tanpa password. */
  values?: Record<string, string>
  /** Data hasil yang aman ditampilkan (mis. member_id terbit, password sementara sekali-tampil). */
  data?: Record<string, string>
}

export const IDLE: ActionState = { status: 'idle', message: '' }

export function okState(message: string, data?: Record<string, string>): ActionState {
  return data ? { status: 'ok', message, data } : { status: 'ok', message }
}

export function errorState(
  message: string,
  extra: { fieldErrors?: Record<string, string>; values?: Record<string, string> } = {},
): ActionState {
  return { status: 'error', message, ...extra }
}

export type GateSession = { adminId: number; sessionId: number; nama: string; peran: AdminRole }

export type GateInput =
  | { status: 'ok'; session: GateSession }
  | { status: 'none' }
  | { status: 'unavailable' }

export type GateResult =
  | { ok: true; session: GateSession }
  | { ok: false; reason: 'bad_origin' | 'unauthenticated' | 'forbidden' | 'unavailable' }

/**
 * Keputusan otorisasi aksi: asal permintaan (CSRF berlapis) -> sesi -> peran.
 * `unauthenticated` dipetakan pemanggil ke redirect /admin/login; sisanya ke ActionState galat.
 */
export function gate(input: GateInput, opts: { role?: AdminRole; sameOrigin: boolean }): GateResult {
  if (!opts.sameOrigin) return { ok: false, reason: 'bad_origin' }
  if (input.status === 'unavailable') return { ok: false, reason: 'unavailable' }
  if (input.status !== 'ok') return { ok: false, reason: 'unauthenticated' }
  const peran = input.session.peran
  if (opts.role && !(peran === 'superadmin' || peran === opts.role)) return { ok: false, reason: 'forbidden' }
  return { ok: true, session: input.session }
}

export const GATE_MESSAGES = {
  bad_origin: 'Permintaan ditolak (asal tidak diizinkan). Muat ulang halaman lalu coba lagi.',
  unauthenticated: 'Sesi berakhir. Silakan masuk lagi.',
  forbidden: 'Akses ditolak: peran Anda tidak mengizinkan aksi ini.',
  unavailable: 'Layanan sedang tidak tersedia. Coba lagi nanti.',
} as const

/** Kode gagal lib/* -> pesan untuk admin. */
export function failMessage(code: string, field?: string): string {
  switch (code) {
    case 'invalid':
      return field ? `Data tidak valid (${field}).` : 'Data tidak valid.'
    case 'not_found':
      return 'Data tidak ditemukan (mungkin sudah dihapus).'
    case 'not_pending':
      return 'Pendaftaran ini sudah diproses sebelumnya. Tidak ada perubahan.'
    case 'duplicate':
      return field === 'email' || !field ? 'Email sudah dipakai data lain.' : `Nilai ${field} sudah dipakai.`
    case 'conflict':
      return 'Data sedang diubah atau bertentangan dengan data lain. Muat ulang lalu coba lagi.'
    case 'unavailable':
      return GATE_MESSAGES.unavailable
    case 'self':
      return 'Aksi ini tidak dapat dilakukan pada akun Anda sendiri.'
    case 'last_superadmin':
      return 'Harus tersisa minimal satu superadmin aktif.'
    case 'wrong_password':
      return 'Kata sandi lama salah.'
    case 'rate_limited':
      return 'Terlalu banyak percobaan. Coba lagi beberapa menit lagi.'
    default:
      return 'Terjadi kesalahan. Coba lagi.'
  }
}

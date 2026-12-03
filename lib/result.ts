/**
 * Bentuk hasil seragam untuk lib/*: `{ ok: true, ... } | { ok: false, code }`.
 * `code` adalah kode mesin singkat (bukan pesan DB mentah); lapisan API memetakannya ke status HTTP.
 */

export type CommonFailCode =
  | 'invalid' // input tidak lolos validasi (lihat `field`)
  | 'not_found'
  | 'duplicate'
  | 'conflict' // status tidak sesuai / transisi tidak diizinkan / referensi
  | 'unavailable' // database tidak bisa dihubungi / belum dikonfigurasi
  | 'db_error' // galat database lain (detail hanya di log server)

export type Ok<T extends object = Record<never, never>> = { ok: true } & T
export type Fail<C extends string = CommonFailCode> = { ok: false; code: C; field?: string }
export type Result<T extends object = Record<never, never>, C extends string = CommonFailCode> = Ok<T> | Fail<C>

export function ok<T extends object>(data: T): Ok<T> {
  return { ok: true, ...data }
}

export function fail<C extends string>(code: C, field?: string): Fail<C> {
  return field ? { ok: false, code, field } : { ok: false, code }
}

/** Halaman untuk daftar admin. */
export type Page<T> = { items: T[]; total: number; page: number; pageSize: number }

export function clampPage(page?: number, pageSize?: number, maxSize = 100): { page: number; pageSize: number; offset: number } {
  const p = Number.isInteger(page) && (page as number) > 0 ? (page as number) : 1
  const s = Number.isInteger(pageSize) && (pageSize as number) > 0 ? Math.min(pageSize as number, maxSize) : 20
  return { page: p, pageSize: s, offset: (p - 1) * s }
}

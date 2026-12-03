import 'server-only'
import { DbError } from './db.ts'
import { InvalidInput } from './normalize.ts'
import { fail, type Fail } from './result.ts'

export type GuardFailCode = 'invalid' | 'duplicate' | 'conflict' | 'unavailable' | 'db_error'

/** Galat yang sengaja dilempar dari dalam tx() untuk membatalkan transaksi dengan kode hasil tertentu. */
export class Abort<C extends string = string> extends Error {
  code: C
  constructor(code: C) {
    super(`abort: ${code}`)
    this.name = 'Abort'
    this.code = code
  }
}

/**
 * Memetakan galat apa pun menjadi `{ ok: false, code }` tanpa membocorkan detail.
 * Galat tak dikenal dicatat dengan nama kelas saja (pesan bisa memuat data pribadi).
 */
export function failFrom(op: string, err: unknown): Fail<GuardFailCode> {
  if (err instanceof InvalidInput) return fail('invalid', err.field)
  if (err instanceof DbError) {
    switch (err.code) {
      case 'not_configured':
        console.error('[lib]', op, 'database belum dikonfigurasi (DB_USER/DB_NAME)')
        return fail('unavailable')
      case 'unavailable':
        return fail('unavailable')
      case 'duplicate':
        return fail('duplicate')
      case 'reference':
      case 'busy':
        return fail('conflict')
      case 'constraint':
        return fail('invalid')
      default:
        return fail('db_error')
    }
  }
  const name = err instanceof Error ? err.name : typeof err
  console.error('[lib]', op, 'galat tak terduga:', name)
  return fail('db_error')
}

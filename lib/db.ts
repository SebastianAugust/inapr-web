import 'server-only'
import mysql from 'mysql2/promise'
import type { Pool, PoolConnection, ResultSetHeader, RowDataPacket } from 'mysql2/promise'

/**
 * Lapisan akses MySQL/MariaDB (satu pool per proses).
 * - Semua query WAJIB memakai placeholder `?` + array nilai (lihat assertParams).
 * - Galat ke pemanggil = DbError dengan kode generik; detail teknis hanya di log server
 *   (kode/errno saja; pesan MySQL TIDAK dicatat karena bisa memuat nilai baris, mis. email duplikat).
 */

export type SqlValue = string | number | boolean | null | Date

export type DbErrorCode =
  | 'not_configured' // env DB_* belum lengkap
  | 'unavailable' // koneksi gagal / server mati / akses ditolak
  | 'duplicate' // pelanggaran UNIQUE
  | 'reference' // pelanggaran foreign key
  | 'constraint' // pelanggaran CHECK
  | 'busy' // deadlock / lock wait timeout
  | 'unknown'

export class DbError extends Error {
  code: DbErrorCode
  constructor(code: DbErrorCode) {
    super(`database: ${code}`)
    this.name = 'DbError'
    this.code = code
  }
}

export type WriteResult = { insertId: number; affectedRows: number }

/** Antarmuka bersama untuk pool dan transaksi. */
export interface Db {
  /** true bila objek ini adalah koneksi di dalam tx(). */
  readonly inTransaction: boolean
  select<T>(sql: string, params?: readonly SqlValue[]): Promise<T[]>
  run(sql: string, params?: readonly SqlValue[]): Promise<WriteResult>
}

type PoolCache = { __inaprDbPool?: Pool }
const globalCache = globalThis as typeof globalThis & PoolCache

function readConfig() {
  const user = process.env.DB_USER
  const database = process.env.DB_NAME
  const port = Number(process.env.DB_PORT || 3306)
  if (!user || !database || !Number.isInteger(port) || port <= 0) {
    throw new DbError('not_configured')
  }
  return {
    // 127.0.0.1, bukan "localhost": Node 17+ bisa memilih ::1 lebih dulu (masalah di Hostinger).
    host: process.env.DB_HOST || '127.0.0.1',
    port,
    user,
    password: process.env.DB_PASSWORD || '',
    database,
  }
}

function getPool(): Pool {
  if (globalCache.__inaprDbPool) return globalCache.__inaprDbPool
  const pool = mysql.createPool({
    ...readConfig(),
    charset: 'utf8mb4_unicode_ci',
    timezone: 'Z',
    dateStrings: ['DATE'], // DATE -> 'YYYY-MM-DD' (sesuai kontrak); DATETIME -> Date (UTC)
    connectionLimit: 5, // hemat untuk shared hosting
    maxIdle: 2,
    idleTimeout: 60_000,
    queueLimit: 100,
    waitForConnections: true,
    connectTimeout: 10_000,
    enableKeepAlive: true,
    multipleStatements: false,
    supportBigNumbers: true,
    bigNumberStrings: false,
    decimalNumbers: false, // DECIMAL tetap string (uang tidak lewat float)
  })
  // Sesi selalu UTC agar DEFAULT CURRENT_TIMESTAMP konsisten dengan timezone 'Z' di driver.
  // Event ini memberi koneksi inti (API callback), bukan versi promise.
  pool.on('connection', (conn) => {
    const core = conn as unknown as { query(sql: string, cb: (err: unknown) => void): void }
    core.query("SET time_zone = '+00:00'", (err) => {
      if (err) logDbError('set_time_zone', err)
    })
  })
  globalCache.__inaprDbPool = pool
  return pool
}

/** Untuk skrip/tes: menutup pool (aplikasi Next tidak perlu memanggil ini). */
export async function closePool(): Promise<void> {
  const pool = globalCache.__inaprDbPool
  globalCache.__inaprDbPool = undefined
  if (pool) await pool.end()
}

const UNAVAILABLE = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EHOSTUNREACH',
  'PROTOCOL_CONNECTION_LOST',
  'PROTOCOL_SEQUENCE_TIMEOUT',
  'ER_ACCESS_DENIED_ERROR',
  'ER_BAD_DB_ERROR',
  'ER_CON_COUNT_ERROR',
  'ER_DBACCESS_DENIED_ERROR',
])

export function classifyDbError(err: unknown): DbErrorCode {
  if (err instanceof DbError) return err.code
  const e = err as { code?: unknown; errno?: unknown; message?: unknown }
  const code = typeof e?.code === 'string' ? e.code : ''
  const errno = typeof e?.errno === 'number' ? e.errno : 0
  if (code === 'ER_DUP_ENTRY' || errno === 1062) return 'duplicate'
  if (code.startsWith('ER_ROW_IS_REFERENCED') || code.startsWith('ER_NO_REFERENCED_ROW') || errno === 1451 || errno === 1452) {
    return 'reference'
  }
  // MySQL 3819 ER_CHECK_CONSTRAINT_VIOLATED, MariaDB 4025 ER_CONSTRAINT_FAILED
  if (errno === 3819 || errno === 4025 || code === 'ER_CHECK_CONSTRAINT_VIOLATED' || code === 'ER_CONSTRAINT_FAILED') {
    return 'constraint'
  }
  if (code === 'ER_LOCK_DEADLOCK' || code === 'ER_LOCK_WAIT_TIMEOUT') return 'busy'
  if (UNAVAILABLE.has(code)) return 'unavailable'
  if (typeof e?.message === 'string' && /pool is closed|queue limit|no connections/i.test(e.message)) return 'unavailable'
  return 'unknown'
}

/** Log server tanpa data pribadi: hanya label operasi, kode, errno, sqlState. */
export function logDbError(op: string, err: unknown): void {
  const e = err as { code?: unknown; errno?: unknown; sqlState?: unknown }
  console.error('[db]', op, {
    kind: classifyDbError(err),
    code: typeof e?.code === 'string' ? e.code : undefined,
    errno: typeof e?.errno === 'number' ? e.errno : undefined,
    sqlState: typeof e?.sqlState === 'string' ? e.sqlState : undefined,
  })
}

function toDbError(op: string, err: unknown): DbError {
  if (err instanceof DbError) return err
  const kind = classifyDbError(err)
  // duplicate/reference adalah hasil wajar yang ditangani pemanggil; sisanya dicatat.
  if (kind !== 'duplicate' && kind !== 'reference') logDbError(op, err)
  return new DbError(kind)
}

/**
 * Menolak nilai non-primitif. mysql2 mengubah objek menjadi `kolom = nilai`
 * (vektor injeksi bila badan JSON diteruskan mentah), jadi hanya primitif yang diterima.
 */
function assertParams(params: readonly SqlValue[]): unknown[] {
  for (const p of params) {
    const t = typeof p
    const okType =
      p === null || t === 'string' || t === 'boolean' || (t === 'number' && Number.isFinite(p)) || p instanceof Date
    if (!okType) throw new TypeError('Parameter SQL tidak valid (hanya string/number/boolean/null/Date)')
  }
  return params as unknown[]
}

type Executor = Pool | PoolConnection

async function doSelect<T>(ex: Executor, sql: string, params: readonly SqlValue[]): Promise<T[]> {
  const values = assertParams(params)
  try {
    const [rows] = await ex.query<RowDataPacket[]>(sql, values)
    return rows as unknown as T[]
  } catch (err) {
    throw toDbError('select', err)
  }
}

async function doRun(ex: Executor, sql: string, params: readonly SqlValue[]): Promise<WriteResult> {
  const values = assertParams(params)
  try {
    const [res] = await ex.query<ResultSetHeader>(sql, values)
    return { insertId: Number(res.insertId), affectedRows: Number(res.affectedRows) }
  } catch (err) {
    throw toDbError('run', err)
  }
}

function poolDb(): Db {
  return {
    inTransaction: false,
    select: (sql, params = []) => doSelect(getPoolOrThrow(), sql, params),
    run: (sql, params = []) => doRun(getPoolOrThrow(), sql, params),
  }
}

function getPoolOrThrow(): Pool {
  try {
    return getPool()
  } catch (err) {
    throw toDbError('pool', err)
  }
}

/** Akses tanpa transaksi (satu pernyataan, autocommit). */
export const db: Db = poolDb()

/** SELECT terparameter. */
export function query<T>(sql: string, params: readonly SqlValue[] = []): Promise<T[]> {
  return db.select<T>(sql, params)
}

/** INSERT/UPDATE/DELETE terparameter. */
export function run(sql: string, params: readonly SqlValue[] = []): Promise<WriteResult> {
  return db.run(sql, params)
}

/**
 * Menjalankan fn dalam satu transaksi. Commit bila fn selesai, rollback bila melempar.
 * Galat yang bukan DbError (mis. galat validasi milik pemanggil) dilempar ulang apa adanya.
 */
export async function tx<T>(fn: (t: Db) => Promise<T>): Promise<T> {
  const pool = getPoolOrThrow()
  let conn: PoolConnection
  try {
    conn = await pool.getConnection()
  } catch (err) {
    throw toDbError('connect', err)
  }
  const t: Db = {
    inTransaction: true,
    select: (sql, params = []) => doSelect(conn, sql, params),
    run: (sql, params = []) => doRun(conn, sql, params),
  }
  try {
    await conn.beginTransaction()
  } catch (err) {
    conn.release()
    throw toDbError('begin', err)
  }
  try {
    const result = await fn(t)
    await conn.commit()
    return result
  } catch (err) {
    try {
      await conn.rollback()
    } catch (rbErr) {
      logDbError('rollback', rbErr)
    }
    if (err instanceof DbError) throw err
    const kind = classifyDbError(err)
    throw kind === 'unknown' ? err : toDbError('tx', err)
  } finally {
    conn.release()
  }
}

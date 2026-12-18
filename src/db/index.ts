import { drizzle, type MySql2Database } from "drizzle-orm/mysql2";
import { createPool, type Pool, type PoolOptions } from "mysql2";
import { getDatabaseSsl, getDatabaseSslCa, getDatabaseUrl, getDbPoolMax } from "@/lib/env";
import * as schema from "./schema";

export type Db = MySql2Database<typeof schema>;

/**
 * Opsi pool mysql2. `timezone: "Z"`: nilai Date yang dikirim lewat SQL mentah dianggap UTC, sama dengan cara Drizzle
 * menyimpan kolom datetime (lihat komentar di schema.ts).
 * - Ukuran pool dari DB_POOL_MAX (bawaan 3): hosting serverless menjalankan banyak instance pendek, masing-masing
 *   dengan pool sendiri, jadi pool kecil supaya batas koneksi database online tidak habis.
 * - Koneksi menganggur dilepas setelah 60 detik (instance yang dibekukan tidak menahan koneksi lama).
 * - DATABASE_SSL=true: TLS dengan verifikasi sertifikat (CA bawaan Node, ditambah DATABASE_SSL_CA bila diisi), minimal TLS 1.2.
 */
export function opsiPool(url: string, connectionLimit = getDbPoolMax()): PoolOptions {
  return {
    uri: url,
    connectionLimit,
    maxIdle: connectionLimit,
    idleTimeout: 60_000,
    enableKeepAlive: true,
    timezone: "Z",
    charset: "utf8mb4_unicode_ci",
    supportBigNumbers: true,
    ...(getDatabaseSsl()
      ? { ssl: { rejectUnauthorized: true, minVersion: "TLSv1.2", ...(getDatabaseSslCa() ? { ca: getDatabaseSslCa() } : {}) } }
      : {}),
  };
}

/** Buat koneksi Drizzle baru di atas pool sendiri (untuk skrip dan tes). Tutup dengan `pool.end()`. */
export function buatDb(url: string, connectionLimit = getDbPoolMax()): { db: Db; pool: Pool } {
  const pool = createPool(opsiPool(url, connectionLimit));
  return { db: drizzle({ client: pool, schema, mode: "default" }), pool };
}

// Satu pool per instance (proses); disimpan di globalThis agar dipakai ulang oleh semua permintaan di instance yang
// sama dan agar hot reload `next dev` tidak membuat pool baru terus. Tidak pernah membuat pool per permintaan.
const globalForDb = globalThis as typeof globalThis & { __inaprPool?: Pool; __inaprDb?: Db };

/** Koneksi Drizzle bersama dari DATABASE_URL, dibuat saat pertama kali dipakai (build tidak butuh database). */
export function getDb(): Db {
  if (!globalForDb.__inaprDb) {
    const { db, pool } = buatDb(getDatabaseUrl());
    globalForDb.__inaprPool = pool;
    globalForDb.__inaprDb = db;
  }
  return globalForDb.__inaprDb;
}

/** Tutup pool bersama (untuk skrip seperti seed). */
export async function closeDb(): Promise<void> {
  const pool = globalForDb.__inaprPool;
  globalForDb.__inaprPool = undefined;
  globalForDb.__inaprDb = undefined;
  if (pool) await pool.promise().end();
}

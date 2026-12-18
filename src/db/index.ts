import { drizzle, type MySql2Database } from "drizzle-orm/mysql2";
import { createPool, type Pool, type PoolOptions } from "mysql2";
import { getDatabaseUrl } from "@/lib/env";
import * as schema from "./schema";

export type Db = MySql2Database<typeof schema>;

/**
 * Opsi pool mysql2. `timezone: "Z"`: nilai Date yang dikirim lewat SQL mentah dianggap UTC, sama dengan cara Drizzle
 * menyimpan kolom datetime (lihat komentar di schema.ts).
 */
export function opsiPool(url: string, connectionLimit = 10): PoolOptions {
  return { uri: url, connectionLimit, timezone: "Z", charset: "utf8mb4_unicode_ci", supportBigNumbers: true };
}

/** Buat koneksi Drizzle baru di atas pool sendiri (untuk skrip dan tes). Tutup dengan `pool.end()`. */
export function buatDb(url: string, connectionLimit = 10): { db: Db; pool: Pool } {
  const pool = createPool(opsiPool(url, connectionLimit));
  return { db: drizzle({ client: pool, schema, mode: "default" }), pool };
}

// Satu pool per proses; disimpan di globalThis agar hot reload `next dev` tidak membuat pool baru terus.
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

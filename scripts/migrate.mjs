#!/usr/bin/env node
// Migrasi database INAPR (R3).
//   npm run db:migrate        -> jalankan db/migrations/NNN_*.sql yang belum tercatat, berurutan, satu kali
//   npm run db:migrate -- --status   -> tampilkan migrasi yang sudah/ belum dijalankan
//   npm run db:seed:dev       -> isi data CONTOH (db/seed.dev.sql); ditolak bila NODE_ENV=production
// Membaca DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME dari env (.env.local / .env dimuat bila ada).
// Password tidak pernah dicetak.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const MIGRATIONS_DIR = path.join(ROOT, 'db', 'migrations');
export const SEED_DEV_FILE = path.join(ROOT, 'db', 'seed.dev.sql');
const MIGRATION_NAME = /^\d{3,}_[a-z0-9_-]+\.sql$/i;
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);

export function loadEnvFiles() {
  for (const name of ['.env.local', '.env']) {
    const file = path.join(ROOT, name);
    // process.loadEnvFile tidak menimpa variabel yang sudah ada di lingkungan.
    if (existsSync(file)) process.loadEnvFile(file);
  }
}

export function dbConfigFromEnv(overrides = {}) {
  const cfg = {
    host: process.env.DB_HOST || '127.0.0.1',
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER || '',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || '',
    ...overrides,
  };
  if (!cfg.user) throw new Error('DB_USER belum diatur');
  if (!Number.isInteger(cfg.port) || cfg.port <= 0) throw new Error('DB_PORT tidak valid');
  return cfg;
}

/** Koneksi khusus migrasi: multipleStatements aktif (hanya untuk berkas SQL tepercaya di repo). */
export async function connect(cfg) {
  const conn = await mysql.createConnection({
    host: cfg.host,
    port: cfg.port,
    user: cfg.user,
    password: cfg.password,
    database: cfg.database || undefined,
    charset: 'utf8mb4_unicode_ci',
    timezone: 'Z',
    multipleStatements: true,
    connectTimeout: 10_000,
  });
  try {
    await conn.query("SET time_zone = '+00:00'");
  } catch (err) {
    conn.destroy(); // jangan biarkan koneksi terbuka (proses bisa menggantung)
    throw err;
  }
  return conn;
}

export function listMigrationFiles(dir = MIGRATIONS_DIR) {
  return readdirSync(dir)
    .filter((f) => MIGRATION_NAME.test(f))
    .sort((a, b) => a.localeCompare(b, 'en'));
}

async function ensureMigrationsTable(conn) {
  await conn.query(
    `CREATE TABLE IF NOT EXISTS schema_migrations (
       nama VARCHAR(190) NOT NULL,
       dijalankan_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
       PRIMARY KEY (nama)
     ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  );
}

async function appliedMigrations(conn) {
  const [rows] = await conn.query('SELECT nama FROM schema_migrations');
  return new Set(rows.map((r) => r.nama));
}

/**
 * Menjalankan migrasi yang belum tercatat. Tiap berkas dibungkus transaksi; catatan:
 * DDL di MySQL/MariaDB melakukan implicit commit, jadi berkas migrasi harus idempoten
 * (CREATE TABLE IF NOT EXISTS, INSERT IGNORE) agar aman dijalankan ulang bila gagal di tengah.
 */
export async function runMigrations(conn, { dir = MIGRATIONS_DIR, log = console.log } = {}) {
  await ensureMigrationsTable(conn);
  const done = await appliedMigrations(conn);
  const ran = [];
  for (const file of listMigrationFiles(dir)) {
    if (done.has(file)) continue;
    const sql = readFileSync(path.join(dir, file), 'utf8');
    log(`-> ${file}`);
    await conn.beginTransaction();
    try {
      await conn.query(sql);
      await conn.query('INSERT INTO schema_migrations (nama, dijalankan_pada) VALUES (?, UTC_TIMESTAMP())', [file]);
      await conn.commit();
    } catch (err) {
      await conn.rollback().catch(() => {});
      throw Object.assign(new Error(`Migrasi ${file} gagal`), { cause: err });
    }
    ran.push(file);
  }
  return ran;
}

export async function runSeedDev(conn, { file = SEED_DEV_FILE } = {}) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Seed dev ditolak: NODE_ENV=production');
  }
  const sql = readFileSync(file, 'utf8');
  await conn.beginTransaction();
  try {
    await conn.query(sql);
    await conn.commit();
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw Object.assign(new Error('Seed dev gagal'), { cause: err });
  }
}

function describeError(err) {
  const c = err && err.cause ? err.cause : err;
  const code = c && c.code ? ` [${c.code}]` : '';
  // sqlMessage untuk DDL/seed tidak memuat data pengguna; password tidak pernah ada di pesan ini.
  const msg = c && c.sqlMessage ? `: ${String(c.sqlMessage).slice(0, 300)}` : '';
  return `${err.message}${code}${msg}`;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const seed = args.has('--seed-dev');
  loadEnvFiles();

  if (seed && process.env.NODE_ENV === 'production') {
    console.error('Ditolak: seed dev tidak boleh dijalankan dengan NODE_ENV=production.');
    process.exit(1);
  }

  let cfg;
  try {
    cfg = dbConfigFromEnv();
    if (!cfg.database) throw new Error('DB_NAME belum diatur');
  } catch (err) {
    console.error(`Konfigurasi DB: ${err.message}. Salin .env.example ke .env.local dan isi.`);
    process.exit(1);
  }

  if (seed && !LOCAL_HOSTS.has(cfg.host) && !args.has('--yes-remote')) {
    console.error(`Ditolak: seed dev hanya untuk DB lokal (DB_HOST=${cfg.host}). Tambah --yes-remote bila memang sengaja.`);
    process.exit(1);
  }

  console.log(`DB: ${cfg.user}@${cfg.host}:${cfg.port}/${cfg.database}`);
  let conn;
  try {
    conn = await connect(cfg);
    if (args.has('--status')) {
      await ensureMigrationsTable(conn);
      const done = await appliedMigrations(conn);
      for (const f of listMigrationFiles()) console.log(`${done.has(f) ? '[x]' : '[ ]'} ${f}`);
    } else if (seed) {
      await runSeedDev(conn);
      console.log('Seed dev selesai.');
    } else {
      const ran = await runMigrations(conn);
      console.log(ran.length ? `Selesai: ${ran.length} migrasi dijalankan.` : 'Tidak ada migrasi baru.');
    }
  } catch (err) {
    console.error(describeError(err));
    process.exitCode = 1;
  } finally {
    if (conn) await conn.end().catch(() => {});
  }
}

const invokedDirectly =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) await main();

// Server untuk uji end-to-end (dipanggil Playwright lewat webServer, bukan langsung).
//
// 1. Menentukan database uji: E2E_DATABASE_URL, atau turunan DATABASE_URL_TEST dengan akhiran _e2e. Nama database
//    WAJIB berakhiran _e2e karena seluruh isinya dihapus setiap kali uji dimulai.
// 2. Menghapus dan membuat ulang database itu, menjalankan migrasi Drizzle, lalu seed (pengaturan, admin awal acak,
//    data contoh).
// 3. Menjalankan `next start` (hasil `next build`) dengan EMAIL_DRIVER=console; log server ditulis ke
//    e2e/.hasil/server.log supaya spec bisa membaca kode masuk dan email lain.
import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { createWriteStream, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { parseEnv } from "node:util";

const require = createRequire(import.meta.url);
const mysql = require("mysql2/promise");
const { drizzle } = require("drizzle-orm/mysql2");
const { migrate } = require("drizzle-orm/mysql2/migrator");

const AKAR = path.resolve(import.meta.dirname, "..");
const HASIL = path.join(AKAR, "e2e", ".hasil");
const PORT = Number(process.env.E2E_PORT ?? 3200);

function bacaEnvLokal() {
  const f = path.join(AKAR, ".env.local");
  return existsSync(f) ? parseEnv(readFileSync(f, "utf8")) : {};
}

function urlDatabaseUji() {
  const lokal = bacaEnvLokal();
  const langsung = process.env.E2E_DATABASE_URL || lokal.E2E_DATABASE_URL;
  let url;
  if (langsung) url = new URL(langsung);
  else {
    const tes = process.env.DATABASE_URL_TEST || lokal.DATABASE_URL_TEST;
    if (!tes) throw new Error("Isi E2E_DATABASE_URL (atau DATABASE_URL_TEST) di environment atau .env.local. Lihat README bagian Uji end-to-end.");
    url = new URL(tes);
    url.pathname = "/" + url.pathname.slice(1).replace(/_test$/, "") + "_e2e";
  }
  const nama = url.pathname.slice(1);
  if (!/^[A-Za-z0-9_]+_e2e$/.test(nama)) throw new Error(`Database uji harus bernama *_e2e (isinya dihapus setiap uji), bukan "${nama}".`);
  return { url: url.toString(), nama };
}

async function siapkanDatabase({ url, nama }) {
  const tanpaDb = new URL(url);
  tanpaDb.pathname = "/";
  const k = await mysql.createConnection(tanpaDb.toString());
  await k.query(`DROP DATABASE IF EXISTS \`${nama}\``);
  await k.query(`CREATE DATABASE \`${nama}\` CHARACTER SET utf8mb4`);
  await k.end();
  const pool = mysql.createPool({ uri: url, connectionLimit: 2 });
  await migrate(drizzle(pool), { migrationsFolder: path.join(AKAR, "drizzle") });
  await pool.end();
}

function jalankanSeed(env) {
  const tsx = path.join(AKAR, "node_modules", "tsx", "dist", "cli.mjs");
  const r = spawnSync(process.execPath, [tsx, "src/db/seed.ts"], { cwd: AKAR, env, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`Seed gagal:\n${r.stdout}\n${r.stderr}`);
}

async function main() {
  if (!existsSync(path.join(AKAR, ".next", "BUILD_ID"))) {
    throw new Error("Belum ada hasil build. Jalankan `npm run build` dulu (atau `npm run test:e2e` yang sudah termasuk build).");
  }
  rmSync(HASIL, { recursive: true, force: true });
  mkdirSync(path.join(HASIL, "storage"), { recursive: true });

  const db = urlDatabaseUji();
  const akun = {
    admin: { email: "admin.e2e@contoh.test", sandi: randomBytes(18).toString("base64url") },
    cronSecret: randomBytes(24).toString("base64url"),
    database: db.nama,
    /** Dipakai spec untuk menyiapkan data yang tidak bisa dibuat lewat UI (mis. memajukan waktu kegiatan). */
    databaseUrl: db.url,
  };
  writeFileSync(path.join(HASIL, "akun.json"), JSON.stringify(akun, null, 2));

  const env = {
    ...process.env,
    NODE_ENV: "production",
    DATABASE_URL: db.url,
    SITE_URL: `http://localhost:${PORT}`,
    SESSION_SECRET: randomBytes(48).toString("base64url"),
    EMAIL_DRIVER: "console",
    EMAIL_FROM: "INAPR <noreply@localhost>",
    UPLOAD_DIR: path.join(HASIL, "storage"),
    CRON_SECRET: akun.cronSecret,
    ADMIN_AWAL_EMAIL: akun.admin.email,
    ADMIN_AWAL_PASSWORD: akun.admin.sandi,
    ADMIN_AWAL_NAMA: "Admin E2E",
  };
  await siapkanDatabase(db);
  // Seed bukan produksi supaya data contoh board ikut terisi.
  jalankanSeed({ ...env, NODE_ENV: "development" });

  const log = createWriteStream(path.join(HASIL, "server.log"));
  const next = path.join(AKAR, "node_modules", "next", "dist", "bin", "next");
  const anak = spawn(process.execPath, [next, "start", "-p", String(PORT)], { cwd: AKAR, env, stdio: ["ignore", "pipe", "pipe"] });
  for (const aliran of [anak.stdout, anak.stderr]) {
    aliran.on("data", (b) => {
      log.write(b);
      process.stdout.write(b);
    });
  }
  const henti = () => anak.kill();
  process.on("SIGINT", henti);
  process.on("SIGTERM", henti);
  anak.on("exit", (kode) => process.exit(kode ?? 0));
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});

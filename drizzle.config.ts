import { existsSync } from "node:fs";
import { defineConfig } from "drizzle-kit";
import { getDatabaseSsl, getDatabaseSslCa, tujuanDatabase } from "./src/lib/env";

// drizzle-kit tidak membaca .env.local sendiri; Next melakukannya hanya untuk app.
if (!process.env.DATABASE_URL && existsSync(".env.local")) process.loadEnvFile(".env.local");

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL belum diatur (lihat .env.example).");

// Cetak database tujuan (tanpa user/kata sandi) supaya jelas `db:migrate` mengenai database yang mana.
const tujuan = tujuanDatabase(url);
const ssl = getDatabaseSsl();
console.error(`[drizzle] database tujuan: ${tujuan.teks}${ssl ? " (SSL)" : ""}${tujuan.lokal ? "" : " (BUKAN lokal)"}`);

// Kredensial dipecah dari URL supaya opsi SSL bisa ikut (bentuk url saja tidak menerima ssl).
const u = new URL(url);
export default defineConfig({
  dialect: "mysql",
  schema: "./src/db/schema.ts",
  out: "./drizzle",
  dbCredentials: {
    host: u.hostname,
    port: Number(u.port || 3306),
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database: decodeURIComponent(u.pathname.slice(1)),
    ...(ssl ? { ssl: { rejectUnauthorized: true, ...(getDatabaseSslCa() ? { ca: getDatabaseSslCa() } : {}) } } : {}),
  },
  strict: true,
  verbose: true,
});

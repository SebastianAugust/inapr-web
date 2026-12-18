// Pemeriksaan environment wajib saat aplikasi BERJALAN di produksi (dipanggil sekali dari src/instrumentation.ts
// sebelum server menerima permintaan). Pesan hanya menyebut NAMA variabel dan alasannya, tidak pernah nilainya.
// Tidak dijalankan saat `next build`, jadi build tetap lulus tanpa variabel database.
import { getDatabaseSsl, getDatabaseSslCa, getDbPoolMax, getUploadMaksMb } from "./env";

type Sumber = Record<string, string | undefined>;

const HOST_LOKAL = new Set(["localhost", "127.0.0.1", "::1", "[::1]"]);

function isi(s: Sumber, nama: string): string | undefined {
  const v = s[nama]?.trim();
  return v ? v : undefined;
}

/** Daftar masalah ("NAMA: alasan"); kosong = lengkap. `VERCEL=1` (diisi platform) menambah syarat khusus Vercel. */
export function masalahEnvProduksi(s: Sumber): string[] {
  const m: string[] = [];
  const diVercel = s.VERCEL === "1";

  const site = isi(s, "SITE_URL");
  if (!site) m.push("SITE_URL: wajib diisi (alamat publik situs, mis. https://inapr.org).");
  else {
    let u: URL | undefined;
    try {
      u = new URL(site);
    } catch {
      m.push("SITE_URL: bukan URL yang valid.");
    }
    if (u) {
      const lokal = HOST_LOKAL.has(u.hostname);
      if (u.protocol !== "https:" && !(u.protocol === "http:" && lokal)) m.push("SITE_URL: harus https:// di produksi.");
      if (lokal && diVercel) m.push("SITE_URL: masih menunjuk localhost; isi dengan domain Vercel atau domain sendiri.");
      if (u.pathname !== "/" || u.search || u.hash) m.push("SITE_URL: cukup asal situs tanpa path, mis. https://inapr.org.");
    }
  }

  const sesi = isi(s, "SESSION_SECRET");
  if (!sesi) m.push("SESSION_SECRET: wajib diisi (acak, minimal 32 karakter).");
  else if (sesi.length < 32) m.push("SESSION_SECRET: minimal 32 karakter.");

  const db = isi(s, "DATABASE_URL");
  if (!db) m.push("DATABASE_URL: wajib diisi (mysql://user:sandi@host:port/nama_db).");
  else if (!/^mysql:\/\/[^/]+\/[^/?#]+/.test(db)) m.push("DATABASE_URL: harus berbentuk mysql://user:sandi@host:port/nama_db.");
  for (const [nama, cek] of [
    ["DATABASE_SSL", () => getDatabaseSsl(s)],
    ["DATABASE_SSL_CA", () => getDatabaseSslCa(s)],
    ["DB_POOL_MAX", () => getDbPoolMax(s)],
    ["UPLOAD_MAKS_MB", () => getUploadMaksMb(s)],
  ] as const) {
    try {
      cek();
    } catch (e) {
      m.push(`${nama}: ${e instanceof Error ? e.message.replace(/^[A-Z_]+ /, "") : "tidak valid."}`);
    }
  }

  const cron = isi(s, "CRON_SECRET");
  if (!cron) m.push("CRON_SECRET: wajib diisi (acak, minimal 16 karakter) untuk /api/cron/pengingat.");
  else if (cron.length < 16) m.push("CRON_SECRET: minimal 16 karakter.");

  const driver = (isi(s, "STORAGE_DRIVER") ?? "lokal").toLowerCase();
  if (driver !== "lokal" && driver !== "blob") m.push('STORAGE_DRIVER: harus "lokal" atau "blob".');
  if (diVercel && driver !== "blob") m.push('STORAGE_DRIVER: di Vercel wajib "blob" (tidak ada disk permanen untuk "lokal").');
  if (driver === "blob") {
    const token = isi(s, "BLOB_READ_WRITE_TOKEN");
    if (!token) m.push("BLOB_READ_WRITE_TOKEN: wajib diisi bila STORAGE_DRIVER=blob (dari Blob store di dashboard Vercel).");
    else if (!token.startsWith("vercel_blob_rw_")) m.push('BLOB_READ_WRITE_TOKEN: bentuknya bukan token baca-tulis Vercel Blob ("vercel_blob_rw_...").');
  }

  const email = (isi(s, "EMAIL_DRIVER") ?? "console").toLowerCase();
  if (email !== "console" && email !== "smtp") m.push('EMAIL_DRIVER: harus "console" atau "smtp".');
  if (email === "smtp") {
    if (!isi(s, "SMTP_HOST")) m.push("SMTP_HOST: wajib diisi bila EMAIL_DRIVER=smtp.");
    const port = Number(isi(s, "SMTP_PORT"));
    if (!Number.isInteger(port) || port < 1 || port > 65535) m.push("SMTP_PORT: wajib diisi bila EMAIL_DRIVER=smtp (465 atau 587).");
    if (!isi(s, "EMAIL_FROM")) m.push('EMAIL_FROM: wajib diisi bila EMAIL_DRIVER=smtp, mis. "INAPR <noreply@domain>".');
    if (isi(s, "SMTP_USER") && !isi(s, "SMTP_PASS")) m.push("SMTP_PASS: wajib diisi bila SMTP_USER diisi.");
  }
  return m;
}

/** Lempar Error berisi daftar masalah (nama variabel saja) bila environment produksi belum lengkap. */
export function pastikanEnvProduksi(s: Sumber = process.env): void {
  const m = masalahEnvProduksi(s);
  if (m.length) throw new Error(`Konfigurasi environment produksi belum lengkap:\n${m.map((x) => `- ${x}`).join("\n")}`);
  if ((isi(s, "EMAIL_DRIVER") ?? "console").toLowerCase() === "console") {
    console.warn("[env] EMAIL_DRIVER=console: email tidak dikirim, hanya dicetak ke log server.");
  }
}

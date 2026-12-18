import { z } from "zod";

/** String kosong dari .env diperlakukan sama dengan tidak diisi. */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), schema.optional());

const envSchema = z
  .object({
    DATABASE_URL: z
      .string()
      .regex(/^mysql:\/\//, "DATABASE_URL harus diawali mysql://"),
    SITE_URL: z.url(),
    SESSION_SECRET: z.string().min(32, "SESSION_SECRET minimal 32 karakter"),
    EMAIL_DRIVER: z.enum(["console", "smtp"]).default("console"),
    SMTP_HOST: optional(z.string()),
    SMTP_PORT: optional(z.coerce.number().int().min(1).max(65535)),
    SMTP_USER: optional(z.string()),
    SMTP_PASS: optional(z.string()),
    EMAIL_FROM: z.string().min(1),
    UPLOAD_DIR: optional(z.string()).transform((v) => v ?? "./storage"),
    CRON_SECRET: z.string().min(16, "CRON_SECRET minimal 16 karakter"),
    ADMIN_AWAL_EMAIL: optional(z.email()),
    ADMIN_AWAL_PASSWORD: optional(z.string().min(12, "ADMIN_AWAL_PASSWORD minimal 12 karakter")),
    ADMIN_AWAL_NAMA: optional(z.string().max(150)),
  })
  .superRefine((env, ctx) => {
    if (env.EMAIL_DRIVER !== "smtp") return;
    for (const key of ["SMTP_HOST", "SMTP_PORT"] as const) {
      if (env[key] === undefined) {
        ctx.addIssue({ code: "custom", path: [key], message: `${key} wajib diisi bila EMAIL_DRIVER=smtp` });
      }
    }
  });

export type Env = z.infer<typeof envSchema>;

/** Validasi env dari sumber apa pun (dipakai langsung oleh tes). Melempar Error berisi daftar masalah. */
export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const detail = result.error.issues.map((i) => `- ${i.path.join(".")}: ${i.message}`).join("\n");
    throw new Error(`Konfigurasi environment tidak valid:\n${detail}`);
  }
  return result.data;
}

let cached: Env | undefined;

/** Env tervalidasi, dibaca saat pertama kali dipakai (bukan saat impor, supaya build tidak butuh semua variabel). */
export function getEnv(): Env {
  cached ??= parseEnv(process.env);
  return cached;
}

const databaseUrlSchema = envSchema.shape.DATABASE_URL;

/**
 * Hanya DATABASE_URL, tervalidasi. Dipakai koneksi database supaya skrip (seed, tes integrasi) tidak perlu
 * mengisi seluruh variabel aplikasi.
 */
export function getDatabaseUrl(source: Record<string, string | undefined> = process.env): string {
  const hasil = databaseUrlSchema.safeParse(source.DATABASE_URL);
  if (!hasil.success) {
    throw new Error(`DATABASE_URL tidak valid atau belum diatur: ${hasil.error.issues[0]?.message ?? ""}`);
  }
  return hasil.data;
}

/** Driver penyimpanan berkas (STORAGE_DRIVER): "lokal" (bawaan, folder UPLOAD_DIR) atau "blob" (Vercel Blob). */
export function getStorageDriver(source: Record<string, string | undefined> = process.env): "lokal" | "blob" {
  const v = source.STORAGE_DRIVER?.trim().toLowerCase();
  if (!v || v === "lokal") return "lokal";
  if (v === "blob") return "blob";
  throw new Error('STORAGE_DRIVER harus "lokal" atau "blob".');
}

/** Token baca-tulis Vercel Blob (BLOB_READ_WRITE_TOKEN). Melempar bila kosong; nilainya tidak pernah dicetak. */
export function getBlobToken(source: Record<string, string | undefined> = process.env): string {
  const v = source.BLOB_READ_WRITE_TOKEN?.trim();
  if (!v) throw new Error("BLOB_READ_WRITE_TOKEN belum diatur (wajib bila STORAGE_DRIVER=blob).");
  return v;
}

/** UPLOAD_MAKS_MB (opsional): batas keras ukuran per berkas dalam MB, angka positif. Undefined bila kosong. */
export function getUploadMaksMb(source: Record<string, string | undefined> = process.env): number | undefined {
  const v = source.UPLOAD_MAKS_MB?.trim();
  if (!v) return undefined;
  const n = Number(v.replace(",", "."));
  if (!Number.isFinite(n) || n <= 0) throw new Error("UPLOAD_MAKS_MB harus angka MB lebih dari 0, mis. 4.");
  return n;
}

/** DATABASE_SSL: "true"/"false" (juga 1/0). Bawaan false (MySQL lokal). Nilai lain = galat yang menyebut namanya. */
export function getDatabaseSsl(source: Record<string, string | undefined> = process.env): boolean {
  const v = source.DATABASE_SSL?.trim().toLowerCase();
  if (!v || v === "false" || v === "0") return false;
  if (v === "true" || v === "1") return true;
  throw new Error('DATABASE_SSL harus "true" atau "false".');
}

/**
 * DATABASE_SSL_CA (opsional): sertifikat CA penyedia database dalam format PEM, untuk penyedia yang memakai CA sendiri
 * (mis. Aiven "Project CA") yang tidak ada di daftar CA bawaan Node. Verifikasi sertifikat tetap penuh; ini hanya
 * menambah CA yang dipercaya. Tanda "\n" harfiah diubah jadi baris baru (env satu baris). Hanya berlaku bila
 * DATABASE_SSL=true. Undefined bila kosong; nilainya tidak pernah dicetak.
 */
export function getDatabaseSslCa(source: Record<string, string | undefined> = process.env): string | undefined {
  const v = source.DATABASE_SSL_CA?.trim();
  if (!v) return undefined;
  const pem = v.replace(/\\n/g, "\n");
  if (!/-----BEGIN CERTIFICATE-----[\s\S]+-----END CERTIFICATE-----/.test(pem)) {
    throw new Error("DATABASE_SSL_CA harus berisi sertifikat PEM (-----BEGIN CERTIFICATE-----).");
  }
  return pem;
}

/** Ukuran pool koneksi per instance (DB_POOL_MAX), bawaan 3: kecil karena hosting serverless menjalankan banyak instance. */
export const DB_POOL_MAX_BAWAAN = 3;
export function getDbPoolMax(source: Record<string, string | undefined> = process.env): number {
  const v = source.DB_POOL_MAX?.trim();
  if (!v) return DB_POOL_MAX_BAWAAN;
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > 50) throw new Error("DB_POOL_MAX harus bilangan bulat 1 sampai 50.");
  return n;
}

/** "host:port/nama_db" dari URL koneksi, tanpa user dan kata sandi (aman dicetak). */
export function tujuanDatabase(url: string): { host: string; teks: string; lokal: boolean } {
  const u = new URL(url);
  const host = u.hostname.replace(/^\[|\]$/g, "");
  return {
    host,
    teks: `${host}:${u.port || "3306"}${u.pathname}`,
    lokal: ["localhost", "127.0.0.1", "::1"].includes(host),
  };
}

/** Folder unggahan (UPLOAD_DIR, bawaan ./storage) tanpa memvalidasi seluruh env. */
export function getUploadDir(source: Record<string, string | undefined> = process.env): string {
  const v = source.UPLOAD_DIR?.trim();
  return v ? v : "./storage";
}

const siteUrlSchema = envSchema.shape.SITE_URL;

/**
 * URL publik situs (SITE_URL) untuk tautan email, metadata, sitemap, dan robots. Bila belum diatur atau tidak valid:
 * di Vercel memakai domain produksi proyek (VERCEL_PROJECT_PRODUCTION_URL, diisi platform saat build dan runtime) supaya
 * halaman yang dirender saat build tidak menyimpan localhost; di luar Vercel http://localhost:3000 supaya build lokal
 * tetap jalan. Saat runtime produksi SITE_URL tetap wajib (src/lib/env-produksi.ts).
 */
export function getSiteUrl(source: Record<string, string | undefined> = process.env): string {
  const hasil = siteUrlSchema.safeParse(source.SITE_URL);
  if (hasil.success) return hasil.data.replace(/\/+$/, "");
  const vercel = source.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (vercel && /^[a-z0-9.-]+$/i.test(vercel)) return `https://${vercel.toLowerCase()}`;
  return "http://localhost:3000";
}

/**
 * SESSION_SECRET untuk HMAC (sesi, hash IP pembatas laju) tanpa memvalidasi seluruh env. Di produksi wajib diisi
 * (minimal 32 karakter); di pengembangan memakai nilai tetap yang bukan rahasia supaya halaman publik tetap bisa dicoba.
 */
export function getRahasiaSesi(source: Record<string, string | undefined> = process.env): string {
  const v = source.SESSION_SECRET;
  if (v && v.length >= 32) return v;
  if (source.NODE_ENV === "production") throw new Error("SESSION_SECRET belum diatur atau kurang dari 32 karakter.");
  return "pengembangan-lokal-bukan-rahasia-jangan-dipakai-produksi";
}

/** Konfigurasi email (driver + pengirim) tanpa memvalidasi seluruh env. Driver bawaan: console. */
export function getEmailConfig(source: Record<string, string | undefined> = process.env): { driver: "console" | "smtp"; from: string } {
  const driver = source.EMAIL_DRIVER?.trim() === "smtp" ? "smtp" : "console";
  const from = source.EMAIL_FROM?.trim() || "INAPR <noreply@localhost>";
  return { driver, from };
}

export type SmtpConfig = { host: string; port: number; secure: boolean; auth?: { user: string; pass: string } };

const smtpSchema = z.object({
  SMTP_HOST: z.string().trim().min(1, "SMTP_HOST wajib diisi bila EMAIL_DRIVER=smtp"),
  SMTP_PORT: z.coerce.number().int().min(1).max(65535),
  SMTP_USER: optional(z.string()),
  SMTP_PASS: optional(z.string()),
});

/** Konfigurasi SMTP tervalidasi (dipakai hanya bila EMAIL_DRIVER=smtp). Port 465 = TLS langsung, lainnya STARTTLS. */
export function getSmtpConfig(source: Record<string, string | undefined> = process.env): SmtpConfig {
  const hasil = smtpSchema.safeParse(source);
  if (!hasil.success) {
    throw new Error(`Konfigurasi SMTP tidak valid: ${hasil.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  }
  const { SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS } = hasil.data;
  return {
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure: SMTP_PORT === 465,
    auth: SMTP_USER ? { user: SMTP_USER, pass: SMTP_PASS ?? "" } : undefined,
  };
}

/**
 * CRON_SECRET untuk endpoint cron (`Authorization: Bearer <CRON_SECRET>`) tanpa memvalidasi seluruh env. Null bila
 * belum diatur atau kurang dari 16 karakter: endpoint cron lalu menolak semua panggilan (tidak ada nilai cadangan,
 * supaya endpoint tidak pernah terbuka tanpa sengaja).
 */
export function getCronSecret(source: Record<string, string | undefined> = process.env): string | null {
  const v = source.CRON_SECRET?.trim();
  return v && v.length >= 16 ? v : null;
}

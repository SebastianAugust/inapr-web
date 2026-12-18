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

/** Folder unggahan (UPLOAD_DIR, bawaan ./storage) tanpa memvalidasi seluruh env. */
export function getUploadDir(source: Record<string, string | undefined> = process.env): string {
  const v = source.UPLOAD_DIR?.trim();
  return v ? v : "./storage";
}

const siteUrlSchema = envSchema.shape.SITE_URL;

/**
 * URL publik situs (SITE_URL) untuk metadata, sitemap, dan robots. Bila belum diatur atau tidak valid, memakai
 * http://localhost:3000 supaya build tetap jalan; di produksi SITE_URL wajib diisi.
 */
export function getSiteUrl(source: Record<string, string | undefined> = process.env): string {
  const hasil = siteUrlSchema.safeParse(source.SITE_URL);
  return (hasil.success ? hasil.data : "http://localhost:3000").replace(/\/+$/, "");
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

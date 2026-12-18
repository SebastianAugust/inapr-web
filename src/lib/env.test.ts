import { describe, expect, it } from "vitest";
import { getDatabaseSsl, getDatabaseSslCa, getDbPoolMax, getSiteUrl, getStorageDriver, getUploadMaksMb, parseEnv, tujuanDatabase } from "./env";

const base = {
  DATABASE_URL: "mysql://root:@127.0.0.1:3306/inapr",
  SITE_URL: "http://localhost:3000",
  SESSION_SECRET: "x".repeat(32),
  EMAIL_FROM: "INAPR <noreply@example.test>",
  CRON_SECRET: "y".repeat(16),
};

describe("parseEnv", () => {
  it("menerima konfigurasi minimal dan mengisi bawaan", () => {
    const env = parseEnv(base);
    expect(env.EMAIL_DRIVER).toBe("console");
    expect(env.UPLOAD_DIR).toBe("./storage");
  });

  it("menganggap string kosong sebagai tidak diisi", () => {
    const env = parseEnv({ ...base, SMTP_PORT: "", UPLOAD_DIR: " ", ADMIN_AWAL_EMAIL: "" });
    expect(env.SMTP_PORT).toBeUndefined();
    expect(env.UPLOAD_DIR).toBe("./storage");
    expect(env.ADMIN_AWAL_EMAIL).toBeUndefined();
  });

  it("menolak DATABASE_URL bukan mysql", () => {
    expect(() => parseEnv({ ...base, DATABASE_URL: "postgres://x" })).toThrow(/DATABASE_URL/);
  });

  it("mewajibkan SMTP_HOST dan SMTP_PORT bila EMAIL_DRIVER=smtp", () => {
    expect(() => parseEnv({ ...base, EMAIL_DRIVER: "smtp" })).toThrow(/SMTP_HOST[\s\S]*SMTP_PORT/);
    const env = parseEnv({ ...base, EMAIL_DRIVER: "smtp", SMTP_HOST: "smtp.example.test", SMTP_PORT: "587" });
    expect(env.SMTP_PORT).toBe(587);
  });

  it("menolak SESSION_SECRET pendek", () => {
    expect(() => parseEnv({ ...base, SESSION_SECRET: "pendek" })).toThrow(/SESSION_SECRET/);
  });
});

describe("env deploy serverless", () => {
  it("tujuanDatabase tanpa kredensial, mengenali host lokal", () => {
    const t = tujuanDatabase("mysql://user:sandi%40rahasia@db.contoh.cloud:4000/inapr_demo");
    expect(t.teks).toBe("db.contoh.cloud:4000/inapr_demo");
    expect(t.teks).not.toContain("sandi");
    expect(t.lokal).toBe(false);
    expect(tujuanDatabase("mysql://u:p@127.0.0.1/inapr_web").lokal).toBe(true);
    expect(tujuanDatabase("mysql://u:p@localhost:3306/inapr_web").teks).toBe("localhost:3306/inapr_web");
  });

  it("DATABASE_SSL, DB_POOL_MAX, STORAGE_DRIVER, UPLOAD_MAKS_MB", () => {
    expect(getDatabaseSsl({})).toBe(false);
    expect(getDatabaseSsl({ DATABASE_SSL: "true" })).toBe(true);
    expect(getDatabaseSsl({ DATABASE_SSL: "false" })).toBe(false);
    expect(() => getDatabaseSsl({ DATABASE_SSL: "ya" })).toThrow(/DATABASE_SSL/);
    expect(getDatabaseSslCa({})).toBeUndefined();
    expect(getDatabaseSslCa({ DATABASE_SSL_CA: "-----BEGIN CERTIFICATE-----\\nABC\\n-----END CERTIFICATE-----" })).toBe(
      "-----BEGIN CERTIFICATE-----\nABC\n-----END CERTIFICATE-----",
    );
    expect(() => getDatabaseSslCa({ DATABASE_SSL_CA: "bukan-pem" })).toThrow(/DATABASE_SSL_CA/);
    expect(getDbPoolMax({})).toBe(3);
    expect(getDbPoolMax({ DB_POOL_MAX: "5" })).toBe(5);
    expect(() => getDbPoolMax({ DB_POOL_MAX: "0" })).toThrow(/DB_POOL_MAX/);
    expect(getStorageDriver({})).toBe("lokal");
    expect(getStorageDriver({ STORAGE_DRIVER: "blob" })).toBe("blob");
    expect(() => getStorageDriver({ STORAGE_DRIVER: "s3" })).toThrow(/STORAGE_DRIVER/);
    expect(getUploadMaksMb({ UPLOAD_MAKS_MB: "4" })).toBe(4);
    expect(() => getUploadMaksMb({ UPLOAD_MAKS_MB: "-1" })).toThrow(/UPLOAD_MAKS_MB/);
  });
});

describe("getSiteUrl", () => {
  it("SITE_URL menang; tanpa itu domain produksi Vercel; terakhir localhost", () => {
    expect(getSiteUrl({ SITE_URL: "https://inapr.org/", VERCEL_PROJECT_PRODUCTION_URL: "x.vercel.app" })).toBe("https://inapr.org");
    expect(getSiteUrl({ VERCEL_PROJECT_PRODUCTION_URL: "inapr-demo.vercel.app" })).toBe("https://inapr-demo.vercel.app");
    expect(getSiteUrl({ VERCEL_PROJECT_PRODUCTION_URL: "bukan host/../x" })).toBe("http://localhost:3000");
    expect(getSiteUrl({})).toBe("http://localhost:3000");
  });
});

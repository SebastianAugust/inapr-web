import { describe, expect, it } from "vitest";
import { masalahEnvProduksi, pastikanEnvProduksi } from "./env-produksi";

const LENGKAP = {
  SITE_URL: "https://inapr-demo.vercel.app",
  SESSION_SECRET: "s".repeat(40),
  DATABASE_URL: "mysql://u:sandi-sangat-rahasia@db.contoh.cloud:4000/inapr_demo",
  DATABASE_SSL: "true",
  CRON_SECRET: "c".repeat(24),
  STORAGE_DRIVER: "blob",
  BLOB_READ_WRITE_TOKEN: "vercel_blob_rw_TOKO_rahasiatoken",
  EMAIL_DRIVER: "smtp",
  SMTP_HOST: "smtp.contoh.cloud",
  SMTP_PORT: "587",
  SMTP_USER: "u",
  SMTP_PASS: "p",
  EMAIL_FROM: "INAPR <noreply@contoh.cloud>",
  VERCEL: "1",
};

describe("validasi env produksi", () => {
  it("lengkap = tanpa masalah", () => {
    expect(masalahEnvProduksi(LENGKAP)).toEqual([]);
  });

  it("menyebut nama setiap variabel yang kurang", () => {
    const m = masalahEnvProduksi({ VERCEL: "1", STORAGE_DRIVER: "blob", EMAIL_DRIVER: "smtp" }).join("\n");
    for (const nama of ["SITE_URL", "SESSION_SECRET", "DATABASE_URL", "CRON_SECRET", "BLOB_READ_WRITE_TOKEN", "SMTP_HOST", "SMTP_PORT", "EMAIL_FROM"]) {
      expect(m).toContain(`${nama}:`);
    }
  });

  it("pesan galat tidak pernah memuat nilai rahasia", () => {
    const buruk = { ...LENGKAP, SESSION_SECRET: "pendek-rahasia", CRON_SECRET: "cron-rahasia", BLOB_READ_WRITE_TOKEN: "token-rahasia-salah", DATABASE_URL: "postgres://x:sandi-rahasia@h/d" };
    let pesan = "";
    try {
      pastikanEnvProduksi(buruk);
    } catch (e) {
      pesan = (e as Error).message;
    }
    expect(pesan).toMatch(/SESSION_SECRET.*\n.*DATABASE_URL/s);
    for (const nilai of ["pendek-rahasia", "cron-rahasia", "token-rahasia-salah", "sandi-rahasia"]) expect(pesan).not.toContain(nilai);
  });

  it("aturan khusus: https, Vercel wajib blob, SMTP_PASS bila SMTP_USER, SITE_URL tanpa path", () => {
    expect(masalahEnvProduksi({ ...LENGKAP, SITE_URL: "http://inapr.org" }).join()).toMatch(/SITE_URL: harus https/);
    expect(masalahEnvProduksi({ ...LENGKAP, SITE_URL: "http://localhost:3000" }).join()).toMatch(/SITE_URL: masih menunjuk localhost/);
    expect(masalahEnvProduksi({ ...LENGKAP, SITE_URL: "https://inapr.org/app" }).join()).toMatch(/SITE_URL: cukup asal situs/);
    expect(masalahEnvProduksi({ ...LENGKAP, STORAGE_DRIVER: "lokal" }).join()).toMatch(/STORAGE_DRIVER: di Vercel wajib "blob"/);
    expect(masalahEnvProduksi({ ...LENGKAP, SMTP_PASS: "" }).join()).toMatch(/SMTP_PASS/);
    expect(masalahEnvProduksi({ ...LENGKAP, DATABASE_SSL: "ya" }).join()).toMatch(/DATABASE_SSL/);
  });

  it("server Node sendiri (bukan Vercel): lokal + console + http://localhost boleh (dipakai uji e2e)", () => {
    expect(
      masalahEnvProduksi({
        SITE_URL: "http://localhost:3200",
        SESSION_SECRET: "s".repeat(40),
        DATABASE_URL: "mysql://u:p@127.0.0.1:3306/inapr_web_e2e",
        CRON_SECRET: "c".repeat(24),
        EMAIL_DRIVER: "console",
      }),
    ).toEqual([]);
  });
});

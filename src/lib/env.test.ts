import { describe, expect, it } from "vitest";
import { parseEnv } from "./env";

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

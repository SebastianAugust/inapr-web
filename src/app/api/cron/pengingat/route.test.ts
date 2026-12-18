import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const palsu = vi.hoisted(() => ({ jalankan: vi.fn() }));
vi.mock("@/db", () => ({ getDb: () => ({}) }));
vi.mock("@/lib/anggota/pengingat", () => ({ jalankanPengingat: palsu.jalankan }));

const { GET, POST, maxDuration } = await import("./route");

const RAHASIA = "rahasia-cron-uji-0123456789";
const URL_CRON = "http://localhost/api/cron/pengingat";
const minta = (method: "GET" | "POST", authorization?: string) =>
  new Request(URL_CRON, { method, headers: authorization ? { authorization } : {} });

describe("/api/cron/pengingat", () => {
  beforeEach(() => {
    vi.stubEnv("CRON_SECRET", RAHASIA);
    palsu.jalankan.mockResolvedValue({ jatuhTempo: 1, dikirim: 1, dilewati: 0, gagal: 0, tersisa: 0, status: {} });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  for (const [method, handler] of [["GET", GET], ["POST", POST]] as const) {
    it(`${method} dengan Bearer CRON_SECRET menjalankan pengingat`, async () => {
      const r = await handler(minta(method, `Bearer ${RAHASIA}`));
      expect(r.status).toBe(200);
      expect(await r.json()).toMatchObject({ ok: true, dikirim: 1 });
      expect(palsu.jalankan).toHaveBeenCalledTimes(1);
    });

    it(`${method} tanpa token, token salah, atau skema lain = 401 tanpa menjalankan pengingat`, async () => {
      for (const auth of [undefined, "Bearer salah", `Basic ${RAHASIA}`, `Bearer ${RAHASIA}x`, RAHASIA]) {
        const r = await handler(minta(method, auth));
        expect(r.status, String(auth)).toBe(401);
        expect(r.headers.get("www-authenticate")).toBe("Bearer");
      }
      expect(palsu.jalankan).not.toHaveBeenCalled();
    });
  }

  it("CRON_SECRET belum diatur (atau terlalu pendek) = 503 untuk semua panggilan", async () => {
    vi.stubEnv("CRON_SECRET", "");
    expect((await GET(minta("GET", "Bearer apa-saja"))).status).toBe(503);
    vi.stubEnv("CRON_SECRET", "pendek");
    expect((await POST(minta("POST", "Bearer pendek"))).status).toBe(503);
    expect(palsu.jalankan).not.toHaveBeenCalled();
  });

  it("galat saat menjalankan = 500 tanpa membocorkan detail", async () => {
    palsu.jalankan.mockRejectedValue(new Error("detail internal"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const r = await GET(minta("GET", `Bearer ${RAHASIA}`));
    expect(r.status).toBe(500);
    expect(await r.text()).not.toContain("detail internal");
  });

  it("vercel.json menjadwalkan route ini sekali sehari pukul 08.00 WIB (01.00 UTC)", () => {
    const v = JSON.parse(readFileSync("vercel.json", "utf8")) as { crons: Array<{ path: string; schedule: string }> };
    expect(v.crons).toEqual([{ path: "/api/cron/pengingat", schedule: "0 1 * * *" }]);
    expect(maxDuration).toBeGreaterThan(0);
  });
});

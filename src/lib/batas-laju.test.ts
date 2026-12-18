// Pembatas laju di database (tabel batas_laju). Butuh MySQL: DATABASE_URL_TEST (database *_test).
import { migrate } from "drizzle-orm/mysql2/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { buatDb } = await import("@/db");
const { batasLaju } = await import("@/db/schema");
const { bersihkanBatasLaju, cobaBatasLaju, jumlahBatasLaju } = await import("./batas-laju");
type Db = import("@/db").Db;

const urlTes = process.env.DATABASE_URL_TEST;

describe.skipIf(!urlTes)("pembatas laju di MySQL", () => {
  let db: Db;
  let tutup: () => Promise<void>;
  const t0 = new Date("2026-12-18T10:00:00.000Z");
  const pada = (ms: number) => new Date(t0.getTime() + ms);
  const coba = (kunci: string, ms: number, nama = "uji") => cobaBatasLaju(db, { nama, batas: 2, jendelaMs: 1000, kunci, sekarang: pada(ms), peluangBersih: 0 });

  beforeAll(async () => {
    const namaDb = new URL(urlTes!).pathname.slice(1);
    if (!namaDb.endsWith("_test")) throw new Error(`DATABASE_URL_TEST harus menunjuk database *_test, bukan "${namaDb}"`);
    const k = buatDb(urlTes!, 4);
    db = k.db;
    tutup = () => k.pool.promise().end();
    await migrate(db, { migrationsFolder: "drizzle" });
  }, 60_000);
  beforeEach(async () => {
    await db.delete(batasLaju);
  });
  afterAll(async () => {
    if (!db) return;
    await db.delete(batasLaju);
    await tutup();
  });

  it("menolak percobaan ke-(batas+1) dalam jendela, lalu pulih (jendela geser)", async () => {
    expect(await coba("a", 0)).toBe(true);
    expect(await coba("a", 100)).toBe(true);
    expect(await coba("a", 200)).toBe(false);
    expect(await coba("b", 200)).toBe(true); // kunci lain tidak terpengaruh
    expect(await coba("a", 200, "nama-lain")).toBe(true); // nama pembatas lain tidak terpengaruh
    expect(await coba("a", 1001)).toBe(true); // percobaan t=0 sudah keluar jendela
    expect(await coba("a", 1050)).toBe(false); // t=100 dan t=1001 masih di jendela
  });

  it("percobaan yang ditolak tidak dicatat; kunci disimpan sebagai hash, bukan mentah", async () => {
    await coba("rani@kampus.ac.id", 0);
    await coba("rani@kampus.ac.id", 1);
    await coba("rani@kampus.ac.id", 2);
    const baris = await db.select().from(batasLaju);
    expect(baris).toHaveLength(2);
    expect(baris.every((b) => /^[a-f0-9]{64}$/.test(b.kunci) && !b.kunci.includes("rani"))).toBe(true);
  });

  it("dua instance (pool terpisah) berbagi hitungan yang sama", async () => {
    const lain = buatDb(urlTes!, 2);
    try {
      expect(await coba("bersama", 0)).toBe(true);
      expect(await cobaBatasLaju(lain.db, { nama: "uji", batas: 2, jendelaMs: 1000, kunci: "bersama", sekarang: pada(10), peluangBersih: 0 })).toBe(true);
      expect(await coba("bersama", 20)).toBe(false);
    } finally {
      await lain.pool.promise().end();
    }
  });

  it("membersihkan baris kedaluwarsa, termasuk di jalur coba (peluangBersih = 1)", async () => {
    await coba("x", 0);
    await coba("y", 0);
    expect(await jumlahBatasLaju(db, "uji", "x", pada(10))).toBe(1);
    expect(await bersihkanBatasLaju(db, pada(500))).toBe(0);
    await cobaBatasLaju(db, { nama: "uji", batas: 2, jendelaMs: 1000, kunci: "z", sekarang: pada(5000), peluangBersih: 1 });
    const sisa = await db.select().from(batasLaju);
    expect(sisa).toHaveLength(1);
    expect(await jumlahBatasLaju(db, "uji", "z", pada(5000))).toBe(1);
  });
});

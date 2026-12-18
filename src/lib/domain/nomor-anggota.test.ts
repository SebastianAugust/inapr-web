import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq, like } from "drizzle-orm";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { buatDb, type Db } from "@/db";
import { counterNomor } from "@/db/schema";
import { jalankanTransaksi } from "@/db/transaksi";
import { buatNomorAnggota, formatNomorAnggota, uraiNomorAnggota } from "./nomor-anggota";

describe("formatNomorAnggota", () => {
  it("TTTTBBHH + iterasi 3 digit", () => {
    expect(formatNomorAnggota("2026-12-10", 1)).toBe("20261210001");
    expect(formatNomorAnggota("2026-01-05", 42)).toBe("20260105042");
    expect(formatNomorAnggota("2028-02-29", 999)).toBe("20280229999");
  });

  it("memakai tanggal Asia/Jakarta dari instan", () => {
    // 9 Des 2026 18:00 UTC = 10 Des 2026 01:00 WIB
    expect(formatNomorAnggota(new Date("2026-12-09T18:00:00Z"), 1)).toBe("20261210001");
  });

  it("menolak iterasi di luar 1-999 dan tanggal yang tidak ada", () => {
    expect(() => formatNomorAnggota("2026-12-10", 0)).toThrow(RangeError);
    expect(() => formatNomorAnggota("2026-12-10", 1000)).toThrow(RangeError);
    expect(() => formatNomorAnggota("2026-02-30", 1)).toThrow(RangeError);
  });

  it("uraiNomorAnggota kebalikan formatNomorAnggota", () => {
    expect(uraiNomorAnggota("20261210001")).toEqual({ tanggal: "2026-12-10", iterasi: 1 });
    expect(uraiNomorAnggota("20260230001")).toBeNull();
    expect(uraiNomorAnggota("20261210000")).toBeNull();
    expect(uraiNomorAnggota("2026121001")).toBeNull();
  });
});

// Tes atomik butuh MySQL sungguhan: isi DATABASE_URL_TEST (database yang namanya berakhiran _test) di .env.local.
// Tanpa itu blok ini dilewati (skipped), bukan gagal.
const urlTes = process.env.DATABASE_URL_TEST;
const TANGGAL_TES = "2099-01-%";

describe.skipIf(!urlTes)("buatNomorAnggota di MySQL (DATABASE_URL_TEST)", () => {
  let db: Db;
  let tutup: () => Promise<void>;
  const terbitkan = (tanggal: Date | string) => jalankanTransaksi(db, (tx) => buatNomorAnggota(tx, tanggal));
  const bersihkan = () => db.delete(counterNomor).where(like(counterNomor.tanggal, TANGGAL_TES));

  beforeAll(async () => {
    const namaDb = new URL(urlTes!).pathname.slice(1);
    if (!namaDb.endsWith("_test")) throw new Error(`DATABASE_URL_TEST harus menunjuk database *_test, bukan "${namaDb}"`);
    const koneksi = buatDb(urlTes!, 25);
    db = koneksi.db;
    tutup = () => koneksi.pool.promise().end();
    await migrate(db, { migrationsFolder: "drizzle" });
    await bersihkan();
  }, 60_000);

  afterAll(async () => {
    if (!db) return;
    await bersihkan();
    await tutup();
  });

  it("dua pemanggilan bersamaan (baris counter belum ada) mendapat nomor berbeda dan berurutan", async () => {
    const hasil = await Promise.all([terbitkan("2099-01-01"), terbitkan("2099-01-01")]);
    expect([...hasil].sort()).toEqual(["20990101001", "20990101002"]);
  });

  it("dua pemanggilan bersamaan saat baris counter sudah ada", async () => {
    const hasil = await Promise.all([terbitkan("2099-01-01"), terbitkan("2099-01-01")]);
    expect([...hasil].sort()).toEqual(["20990101003", "20990101004"]);
  });

  it("20 persetujuan bersamaan: tidak ada nomor kembar dan tidak ada yang terlewat", async () => {
    const hasil = await Promise.all(Array.from({ length: 20 }, () => terbitkan("2099-01-02")));
    expect(new Set(hasil).size).toBe(20);
    expect([...hasil].sort()).toEqual(Array.from({ length: 20 }, (_, i) => formatNomorAnggota("2099-01-02", i + 1)));
  });

  it("iterasi reset tiap hari", async () => {
    expect(await terbitkan("2099-01-03")).toBe("20990103001");
    expect(await terbitkan("2099-01-04")).toBe("20990104001");
    expect(await terbitkan("2099-01-03")).toBe("20990103002");
  });

  it("tanggal mengikuti Asia/Jakarta: 3 Jan 17:30 UTC masuk 4 Jan", async () => {
    expect(await terbitkan(new Date("2099-01-03T17:30:00Z"))).toBe("20990104002");
  });

  it("transaksi yang batal tidak memakan nomor", async () => {
    await expect(
      jalankanTransaksi(db, async (tx) => {
        await buatNomorAnggota(tx, "2099-01-05");
        throw new Error("persetujuan gagal");
      }),
    ).rejects.toThrow("persetujuan gagal");
    expect(await terbitkan("2099-01-05")).toBe("20990105001");
  });

  it("menolak iterasi ke-1000 dalam satu hari", async () => {
    await db.insert(counterNomor).values({ jenis: "anggota", tanggal: "2099-01-06", terakhir: 999 });
    await expect(terbitkan("2099-01-06")).rejects.toThrow(/habis/);
    const [baris] = await db
      .select()
      .from(counterNomor)
      .where(and(eq(counterNomor.jenis, "anggota"), eq(counterNomor.tanggal, "2099-01-06")));
    expect(baris?.terakhir).toBe(999);
  });
});

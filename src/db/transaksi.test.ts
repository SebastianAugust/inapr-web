import { describe, expect, it, vi } from "vitest";
import { galatBisaDiulang, jalankanTransaksi, type Transaksi } from "./transaksi";

const galatMysql = (errno: number) => Object.assign(new Error(`errno ${errno}`), { errno });

/** Pengganti db.transaction: menjalankan callback dengan objek tx palsu. */
function dbPalsu() {
  const transaction = vi.fn(async (kerja: (tx: Transaksi) => Promise<unknown>) => kerja({} as Transaksi));
  return { transaction } as unknown as Parameters<typeof jalankanTransaksi>[0] & { transaction: typeof transaction };
}

describe("jalankanTransaksi", () => {
  it("mengenali deadlock MySQL, juga bila dibungkus DrizzleQueryError (cause)", () => {
    expect(galatBisaDiulang(galatMysql(1213))).toBe(true);
    expect(galatBisaDiulang(new Error("query gagal", { cause: galatMysql(1213) }))).toBe(true);
    expect(galatBisaDiulang(galatMysql(1205))).toBe(true);
    expect(galatBisaDiulang(galatMysql(1062))).toBe(false); // duplikat, bukan untuk diulang
    expect(galatBisaDiulang(new Error("lain"))).toBe(false);
  });

  it("mengulang seluruh transaksi saat deadlock lalu berhasil", async () => {
    const db = dbPalsu();
    let ke = 0;
    const hasil = await jalankanTransaksi(db, async () => {
      ke++;
      if (ke < 3) throw galatMysql(1213);
      return "ok";
    });
    expect(hasil).toBe("ok");
    expect(db.transaction).toHaveBeenCalledTimes(3);
  });

  it("tidak mengulang galat lain dan berhenti setelah batas percobaan", async () => {
    const db = dbPalsu();
    await expect(jalankanTransaksi(db, async () => Promise.reject(galatMysql(1062)))).rejects.toThrow("1062");
    expect(db.transaction).toHaveBeenCalledTimes(1);

    const db2 = dbPalsu();
    await expect(jalankanTransaksi(db2, async () => Promise.reject(galatMysql(1213)), 3)).rejects.toThrow("1213");
    expect(db2.transaction).toHaveBeenCalledTimes(3);
  });
});

import type { Db } from "./index";

/** Transaksi Drizzle untuk koneksi `Db`. */
export type Transaksi = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** Kode galat MySQL yang membatalkan transaksi dan aman diulang dari awal. */
const GALAT_BISA_DIULANG = new Set([1213 /* ER_LOCK_DEADLOCK */, 1205 /* ER_LOCK_WAIT_TIMEOUT */]);

/** True bila galat (atau penyebabnya, mis. di dalam DrizzleQueryError) adalah deadlock/lock wait timeout MySQL. */
export function galatBisaDiulang(galat: unknown): boolean {
  for (let g: unknown = galat, i = 0; g && typeof g === "object" && i < 5; i++) {
    const errno = (g as { errno?: unknown }).errno;
    if (typeof errno === "number" && GALAT_BISA_DIULANG.has(errno)) return true;
    g = (g as { cause?: unknown }).cause;
  }
  return false;
}

const tunda = (ms: number) => new Promise<void>((selesai) => setTimeout(selesai, ms));

/**
 * Jalankan `kerja` di dalam transaksi; bila MySQL membatalkannya karena deadlock, seluruh transaksi diulang
 * (maksimal `percobaan` kali). `kerja` harus aman diulang: efek di luar database (email, berkas) dilakukan
 * SETELAH fungsi ini selesai.
 */
export async function jalankanTransaksi<T>(
  db: Pick<Db, "transaction">,
  kerja: (tx: Transaksi) => Promise<T>,
  percobaan = 5,
): Promise<T> {
  for (let ke = 1; ; ke++) {
    try {
      return await db.transaction(kerja);
    } catch (galat) {
      if (ke >= percobaan || !galatBisaDiulang(galat)) throw galat;
      await tunda(5 * ke + Math.random() * 20 * ke);
    }
  }
}

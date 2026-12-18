// Nomor anggota: tahun(4) bulan(2) tanggal(2) iterasi(3), mis. 20261210001 = 10 Des 2026, urutan ke-1 hari itu.
// Tanggal menurut Asia/Jakarta. Iterasi diambil dari tabel counter_nomor di dalam transaksi persetujuan sehingga
// dua persetujuan bersamaan tidak pernah mendapat nomor yang sama, dan nomor tidak terpakai bila transaksi batal.
import { and, eq, sql } from "drizzle-orm";
import { counterNomor } from "@/db/schema";
import type { Transaksi } from "@/db/transaksi";
import { keTanggalKalender, uraiTanggal, type TanggalKalender } from "./tanggal";

export const ITERASI_MAKS = 999;
const POLA_NOMOR = /^(\d{4})(\d{2})(\d{2})(\d{3})$/;

/** Susun nomor dari tanggal kalender dan iterasi (1-999). */
export function formatNomorAnggota(tanggal: Date | TanggalKalender, iterasi: number): string {
  if (!Number.isInteger(iterasi) || iterasi < 1 || iterasi > ITERASI_MAKS) {
    throw new RangeError(`Iterasi nomor anggota harus 1-${ITERASI_MAKS}, didapat ${iterasi}`);
  }
  const t = uraiTanggal(keTanggalKalender(tanggal));
  return `${t.tahun}${String(t.bulan).padStart(2, "0")}${String(t.hari).padStart(2, "0")}${String(iterasi).padStart(3, "0")}`;
}

/** Urai nomor anggota; null bila formatnya salah atau tanggalnya tidak ada. */
export function uraiNomorAnggota(nomor: string): { tanggal: TanggalKalender; iterasi: number } | null {
  const m = POLA_NOMOR.exec(nomor);
  if (!m) return null;
  const tanggal = `${m[1]}-${m[2]}-${m[3]}`;
  const iterasi = Number(m[4]);
  try {
    uraiTanggal(tanggal);
  } catch {
    return null;
  }
  return iterasi >= 1 ? { tanggal, iterasi } : null;
}

/**
 * Terbitkan nomor anggota berikutnya untuk tanggal (kalender Asia/Jakarta) `tanggal`.
 * WAJIB dipanggil di dalam transaksi, sebaiknya lewat `jalankanTransaksi` (src/db/transaksi.ts) yang mengulang
 * transaksi bila MySQL mendeteksi deadlock (bisa terjadi pada baris pertama hari itu saat dua upsert bersamaan).
 * Baris counter dikunci (X lock) sampai transaksi selesai, sehingga persetujuan lain menunggu, tidak kembar.
 */
export async function buatNomorAnggota(tx: Transaksi, tanggal: Date | TanggalKalender): Promise<string> {
  const hari = keTanggalKalender(tanggal);
  await tx
    .insert(counterNomor)
    .values({ jenis: "anggota", tanggal: hari, terakhir: 1 })
    .onDuplicateKeyUpdate({ set: { terakhir: sql`${counterNomor.terakhir} + 1` } });
  const [baris] = await tx
    .select({ terakhir: counterNomor.terakhir })
    .from(counterNomor)
    .where(and(eq(counterNomor.jenis, "anggota"), eq(counterNomor.tanggal, hari)))
    .for("update");
  if (!baris) throw new Error("Counter nomor anggota tidak ditemukan setelah upsert");
  if (baris.terakhir > ITERASI_MAKS) {
    throw new Error(`Kuota nomor anggota untuk ${hari} habis (maks ${ITERASI_MAKS} per hari)`);
  }
  return formatNomorAnggota(hari, baris.terakhir);
}

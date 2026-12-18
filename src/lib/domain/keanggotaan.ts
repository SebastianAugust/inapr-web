// Aturan masa berlaku dan status anggota (docs/DESIGN-SPEC.md bagian 3). Fungsi murni, tanpa akses database.
import { keTanggalKalender, selisihHari, tambahBulan, tanggalJakarta, type TanggalKalender } from "./tanggal";

function pastikanBulan(bulan: number): void {
  if (!Number.isInteger(bulan) || bulan < 1) throw new RangeError("Lama berlaku harus bilangan bulat >= 1 bulan");
}

/**
 * Tanggal berakhir keanggotaan baru: tanggal disetujui (kalender Asia/Jakarta) + N bulan kalender.
 * 10 Des 2026 + 12 bulan = 10 Des 2027; 31 Jan + 1 bulan = hari terakhir Februari.
 */
export function hitungBerlakuSampai(tanggalSetuju: Date | TanggalKalender, bulan: number): TanggalKalender {
  pastikanBulan(bulan);
  return tambahBulan(keTanggalKalender(tanggalSetuju), bulan);
}

/**
 * Tanggal berakhir setelah perpanjangan disetujui.
 * - Masa berlaku lama belum lewat (berlakuSampaiLama >= tanggal persetujuan): dasar = berlakuSampaiLama,
 *   sehingga sisa masa berlaku tidak hilang.
 * - Sudah lewat: dasar = tanggal persetujuan, sehingga anggota tidak membayar untuk masa kedaluwarsa.
 * Hasil = dasar + N bulan. ASUMSI (perlu konfirmasi Bas, lihat docs/log/KEPUTUSAN.md).
 */
export function hitungPerpanjangan(
  berlakuSampaiLama: TanggalKalender | null,
  tanggalPersetujuan: Date | TanggalKalender,
  bulan: number,
): TanggalKalender {
  pastikanBulan(bulan);
  const setuju = keTanggalKalender(tanggalPersetujuan);
  const lama = berlakuSampaiLama === null ? null : keTanggalKalender(berlakuSampaiLama);
  const dasar = lama !== null && lama >= setuju ? lama : setuju;
  return tambahBulan(dasar, bulan);
}

export const STATUS_ANGGOTA = ["aktif", "segera_berakhir", "kedaluwarsa"] as const;
export type StatusAnggota = (typeof STATUS_ANGGOTA)[number];

export const LABEL_STATUS_ANGGOTA: Record<StatusAnggota, string> = {
  aktif: "Aktif",
  segera_berakhir: "Segera berakhir",
  kedaluwarsa: "Kedaluwarsa",
};

/**
 * Status anggota pada hari `sekarang` (kalender Asia/Jakarta).
 * - kedaluwarsa: hari ini sudah melewati berlakuSampai (tanggal berlakuSampai sendiri masih aktif).
 * - segera_berakhir: sisa hari (berlakuSampai - hari ini) <= ambangHari.
 * - aktif: selain itu.
 */
export function statusAnggota(berlakuSampai: TanggalKalender, sekarang: Date, ambangHari: number): StatusAnggota {
  if (!Number.isInteger(ambangHari) || ambangHari < 0) throw new RangeError("Ambang hari harus bilangan bulat >= 0");
  const sisa = selisihHari(tanggalJakarta(sekarang), keTanggalKalender(berlakuSampai));
  if (sisa < 0) return "kedaluwarsa";
  if (sisa <= ambangHari) return "segera_berakhir";
  return "aktif";
}

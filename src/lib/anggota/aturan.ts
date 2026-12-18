// Aturan murni area anggota (H2, H4) dan pengingat masa berlaku (cron M3). Tanpa akses database.
import type { StatusAnggota } from "@/lib/domain/keanggotaan";
import { keTanggalKalender, selisihHari, tanggalJakarta, type TanggalKalender } from "@/lib/domain/tanggal";

/** Pengingat terakhir sebelum berakhir (H-7). Pengingat pertama = ambang "segera berakhir" dari Pengaturan (H-30). */
export const HARI_PENGINGAT_AKHIR = 7;

/** Sisa hari sampai `berlakuSampai` menurut kalender Asia/Jakarta (0 = hari ini hari terakhir, negatif = lewat). */
export function sisaHari(berlakuSampai: TanggalKalender, sekarang: Date): number {
  return selisihHari(tanggalJakarta(sekarang), keTanggalKalender(berlakuSampai));
}

/** H2: tombol "Perpanjang keanggotaan" (dan H4) hanya untuk status segera berakhir atau kedaluwarsa. */
export function bolehPerpanjang(status: StatusAnggota): boolean {
  return status === "segera_berakhir" || status === "kedaluwarsa";
}

/** Keadaan perpanjangan di H2/H4. */
export type KeadaanPerpanjangan =
  | { boleh: true }
  | { boleh: false; alasan: "masih-aktif" | "sedang-diperiksa" };

export function keadaanPerpanjangan(status: StatusAnggota, adaYangMenunggu: boolean): KeadaanPerpanjangan {
  if (adaYangMenunggu) return { boleh: false, alasan: "sedang-diperiksa" };
  return bolehPerpanjang(status) ? { boleh: true } : { boleh: false, alasan: "masih-aktif" };
}

/**
 * Hari-hari pengingat, dari yang terjauh: [ambang, 7]. Ambang <= 7 berarti hanya satu pengingat (pada ambang itu).
 * Ambang 0 tetap menghasilkan [0] (pengingat di hari terakhir).
 */
export function hariPengingat(ambangHari: number): number[] {
  const ambang = Math.max(0, Math.floor(ambangHari));
  return ambang > HARI_PENGINGAT_AKHIR ? [ambang, HARI_PENGINGAT_AKHIR] : [ambang];
}

/** Jenis baris pengingat_terkirim: "h-30", "h-7". */
export function jenisPengingat(hari: number): string {
  return `h-${hari}`;
}

/**
 * Pengingat yang jatuh tempo untuk sisa hari tertentu: ambang terkecil yang sudah dicapai (sisa <= ambang).
 * Memakai jendela, bukan tanggal tepat, supaya hari yang terlewat (cron mati sehari) tetap mengirim pengingatnya:
 * sisa 30..8 = "h-30", sisa 7..0 = "h-7". Sudah lewat (negatif) atau masih jauh = null.
 */
export function pengingatJatuhTempo(sisa: number, ambangHari: number): { hari: number; jenis: string } | null {
  if (sisa < 0) return null;
  const daftar = hariPengingat(ambangHari);
  const cocok = [...daftar].reverse().find((h) => sisa <= h);
  return cocok === undefined ? null : { hari: cocok, jenis: jenisPengingat(cocok) };
}

export type CalonPengingat = {
  anggotaId: number;
  email: string;
  nomorAnggota: string;
  berlakuSampai: TanggalKalender;
  /** Ada pembayaran perpanjangan yang masih menunggu pemeriksaan. */
  perpanjanganMenunggu: boolean;
  /** Jenis pengingat yang SUDAH tercatat untuk masa berlaku ini. */
  sudahTerkirim: string[];
};

export type PengingatTerpilih = CalonPengingat & { jenis: string; sisaHari: number };

/**
 * Pilih penerima pengingat: anggota yang pengingatnya jatuh tempo, belum pernah dikirim untuk masa berlaku yang sama,
 * dan tidak sedang menunggu pemeriksaan perpanjangan. Bila pengingat yang lebih dekat (h-7) sudah terkirim,
 * pengingat yang lebih jauh tidak dikirim lagi.
 */
export function pilihPenerimaPengingat(calon: CalonPengingat[], sekarang: Date, ambangHari: number): PengingatTerpilih[] {
  const hasil: PengingatTerpilih[] = [];
  for (const c of calon) {
    if (c.perpanjanganMenunggu) continue;
    const sisa = sisaHari(c.berlakuSampai, sekarang);
    const tempo = pengingatJatuhTempo(sisa, ambangHari);
    if (!tempo) continue;
    const terkirimLebihDekat = c.sudahTerkirim.some((j) => {
      const h = Number(j.replace(/^h-/, ""));
      return Number.isInteger(h) && h <= tempo.hari;
    });
    if (terkirimLebihDekat) continue;
    hasil.push({ ...c, jenis: tempo.jenis, sisaHari: sisa });
  }
  return hasil;
}

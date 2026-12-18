// Aturan murni halaman Pengaturan (B4): rentang nilai yang boleh, skema zod per kartu, dan contoh hasil
// perhitungan. Tanpa DB; dipakai server (validasi) dan klien (contoh "Berlaku sampai ..." yang langsung berubah).
import { z } from "zod";
import { hitungBerlakuSampai } from "@/lib/domain/keanggotaan";
import { formatTanggalKalender } from "@/lib/publik/format";
import { BATAS_UNGGAH_BYTE } from "@/lib/unggah";
import type { KunciPengaturan } from "@/lib/pengaturan";

/** Rentang nilai pengaturan. Batas unggah tidak boleh melebihi batas keras server (BATAS_UNGGAH_BYTE). */
export const RENTANG = {
  biaya: { min: 0, maks: 10_000_000 },
  lamaBerlakuBulan: { min: 1, maks: 60 },
  ambangSegeraBerakhirHari: { min: 1, maks: 180 },
  batasUploadMb: { min: 1, maks: BATAS_UNGGAH_BYTE / 1024 / 1024 },
} as const;

const rp = (n: number) => `Rp${n.toLocaleString("id-ID")}`;

/** Bilangan bulat dari isian (boleh berisi titik ribuan atau spasi: "100.000" -> 100000). */
const angkaBulat = (label: string, min: number, maks: number, satuan: (n: number) => string = String) =>
  z
    .string()
    .trim()
    .transform((v) => v.replace(/[.\s]/g, ""))
    .pipe(
      z
        .string()
        .min(1, `${label} wajib diisi.`)
        .regex(/^\d+$/, `${label} berupa angka bulat.`)
        .transform(Number)
        .refine((n) => n >= min && n <= maks, `${label} antara ${satuan(min)} dan ${satuan(maks)}.`),
    );

const teks = (label: string, maks: number, wajib = false) =>
  z
    .string()
    .trim()
    .max(maks, `${label} maksimal ${maks} karakter.`)
    .refine((v) => !wajib || v.length > 0, `${label} wajib diisi.`);

export const skemaBiaya = z.object({
  biaya_keanggotaan: angkaBulat("Biaya", RENTANG.biaya.min, RENTANG.biaya.maks, rp),
  rekening_bank: teks("Nama bank", 100),
  rekening_nomor: teks("Nomor rekening", 40).refine((v) => /^[\d\s.-]*$/.test(v), "Nomor rekening hanya berisi angka, spasi, titik, atau tanda hubung."),
  rekening_pemilik: teks("Nama pemilik", 150),
});

export const skemaMasaBerlaku = z
  .object({
    lama_berlaku_bulan: angkaBulat("Lama masa berlaku", RENTANG.lamaBerlakuBulan.min, RENTANG.lamaBerlakuBulan.maks, (n) => `${n} bulan`),
    ambang_segera_berakhir_hari: angkaBulat(
      "Pengingat segera berakhir",
      RENTANG.ambangSegeraBerakhirHari.min,
      RENTANG.ambangSegeraBerakhirHari.maks,
      (n) => `${n} hari`,
    ),
  })
  .refine((v) => v.ambang_segera_berakhir_hari < v.lama_berlaku_bulan * 28, {
    path: ["ambang_segera_berakhir_hari"],
    message: "Pengingat harus lebih pendek dari masa berlaku.",
  });

export const skemaPenandatangan = z.object({
  penandatangan_nama: teks("Nama", 150, true),
  penandatangan_jabatan: teks("Jabatan", 150, true),
});

export const skemaUnggahan = z.object({
  batas_upload_mb: angkaBulat("Batas ukuran berkas", RENTANG.batasUploadMb.min, RENTANG.batasUploadMb.maks, (n) => `${n} MB`),
});

export const KARTU_PENGATURAN = {
  biaya: skemaBiaya,
  masa: skemaMasaBerlaku,
  penandatangan: skemaPenandatangan,
  unggahan: skemaUnggahan,
} as const;
export type KartuPengaturan = keyof typeof KARTU_PENGATURAN;

/** Field tiap kartu (urutan formulir). */
export const FIELD_KARTU: Record<KartuPengaturan, KunciPengaturan[]> = {
  biaya: ["biaya_keanggotaan", "rekening_bank", "rekening_nomor", "rekening_pemilik"],
  masa: ["lama_berlaku_bulan", "ambang_segera_berakhir_hari"],
  penandatangan: ["penandatangan_nama", "penandatangan_jabatan"],
  unggahan: ["batas_upload_mb"],
};

/** B4: 'Contoh di kartu: "Berlaku sampai 10 Desember 2027"', dihitung dari tanggal hari ini sebagai tanggal setuju. */
export function contohBerlakuSampai(hariIni: string, lamaBulan: number): string | null {
  if (!Number.isInteger(lamaBulan) || lamaBulan < RENTANG.lamaBerlakuBulan.min || lamaBulan > RENTANG.lamaBerlakuBulan.maks) return null;
  return `Berlaku sampai ${formatTanggalKalender(hitungBerlakuSampai(hariIni, lamaBulan))}`;
}

/** Nama pengaturan untuk kalimat audit (B10 "Mengubah biaya keanggotaan dari Rp100.000 ke Rp[N]"). */
export const NAMA_PENGATURAN: Record<KunciPengaturan, string> = {
  biaya_keanggotaan: "biaya keanggotaan",
  lama_berlaku_bulan: "lama masa berlaku",
  ambang_segera_berakhir_hari: "pengingat segera berakhir",
  batas_upload_mb: "batas ukuran berkas",
  rekening_bank: "nama bank rekening tujuan",
  rekening_nomor: "nomor rekening tujuan",
  rekening_pemilik: "nama pemilik rekening",
  penandatangan_nama: "nama penandatangan",
  penandatangan_jabatan: "jabatan penandatangan",
  penandatangan_ttd: "tanda tangan penandatangan",
};

/** Nilai pengaturan untuk dibaca manusia: "100000" -> "Rp100.000", "12" -> "12 bulan". */
export function nilaiPengaturanTampil(kunci: string, nilai: unknown): string {
  const s = nilai === null || nilai === undefined || nilai === "" ? "(kosong)" : String(nilai);
  if (s === "(kosong)") return s;
  const n = Number(s);
  switch (kunci) {
    case "biaya_keanggotaan":
      return Number.isFinite(n) ? rp(n) : s;
    case "lama_berlaku_bulan":
      return `${s} bulan`;
    case "ambang_segera_berakhir_hari":
      return `${s} hari`;
    case "batas_upload_mb":
      return `${s} MB`;
    default:
      return s;
  }
}

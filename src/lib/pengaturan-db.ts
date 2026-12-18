// Pembacaan pengaturan bertipe yang bisa dipakai di dalam transaksi (oper `tx`) maupun di luar (oper `getDb()`).
// Nilai rusak atau kosong jatuh ke PENGATURAN_AWAL, supaya keputusan admin tidak gagal karena pengaturan terhapus.
import { inArray } from "drizzle-orm";
import type { Db } from "@/db";
import { pengaturan } from "@/db/schema";
import type { Transaksi } from "@/db/transaksi";
import { PENGATURAN_AWAL, type KunciPengaturan } from "./pengaturan";

export type AturanKeanggotaan = {
  /** Biaya keanggotaan (rupiah). */
  biaya: number;
  /** Lama berlaku keanggotaan baru dan perpanjangan (bulan, >= 1). */
  lamaBerlakuBulan: number;
  /** Status "segera berakhir" bila sisa masa berlaku <= ambang ini (hari, >= 0). */
  ambangSegeraBerakhirHari: number;
  /** `ttdPath`: path privat PNG tanda tangan (B4), null bila belum diunggah. */
  penandatangan: { nama: string; jabatan: string; ttdPath: string | null };
};

const KUNCI: KunciPengaturan[] = [
  "biaya_keanggotaan",
  "lama_berlaku_bulan",
  "ambang_segera_berakhir_hari",
  "penandatangan_nama",
  "penandatangan_jabatan",
  "penandatangan_ttd",
];

/** Bilangan bulat >= minimal dari teks pengaturan; selain itu nilai awal. */
export function angkaPengaturan(nilai: string | undefined, kunci: KunciPengaturan, minimal: number): number {
  const n = Number(nilai);
  if (nilai !== undefined && nilai.trim() !== "" && Number.isInteger(n) && n >= minimal) return n;
  return Number(PENGATURAN_AWAL[kunci]);
}

function teksPengaturan(nilai: string | undefined, kunci: KunciPengaturan): string {
  const v = nilai?.trim();
  return v ? v : PENGATURAN_AWAL[kunci];
}

export async function bacaAturanKeanggotaan(db: Db | Transaksi): Promise<AturanKeanggotaan> {
  const baris = await db.select({ kunci: pengaturan.kunci, nilai: pengaturan.nilai }).from(pengaturan).where(inArray(pengaturan.kunci, KUNCI));
  const p = new Map(baris.map((b) => [b.kunci, b.nilai]));
  return {
    biaya: angkaPengaturan(p.get("biaya_keanggotaan"), "biaya_keanggotaan", 0),
    lamaBerlakuBulan: angkaPengaturan(p.get("lama_berlaku_bulan"), "lama_berlaku_bulan", 1),
    ambangSegeraBerakhirHari: angkaPengaturan(p.get("ambang_segera_berakhir_hari"), "ambang_segera_berakhir_hari", 0),
    penandatangan: {
      nama: teksPengaturan(p.get("penandatangan_nama"), "penandatangan_nama"),
      jabatan: teksPengaturan(p.get("penandatangan_jabatan"), "penandatangan_jabatan"),
      ttdPath: p.get("penandatangan_ttd")?.trim() || null,
    },
  };
}

import "server-only";
import { inArray } from "drizzle-orm";
import { connection } from "next/server";
import { cache } from "react";
import { getDb } from "@/db";
import { pengaturan } from "@/db/schema";
import { PENGATURAN_AWAL, type KunciPengaturan } from "@/lib/pengaturan";
import { batasKerasUnggah, batasTotalKiriman } from "@/lib/storage/batas";
import { batasUnggahEfektif } from "./skema";

export type PengaturanDaftar = {
  biaya: number;
  lamaBerlakuBulan: number;
  batasUnggahByte: number;
  /** Batas total berkas dalam satu kiriman (foto + bukti), null bila server tidak membatasi body (driver lokal). */
  batasTotalByte: number | null;
  rekening: { bank: string; nomor: string; pemilik: string };
};

const KUNCI: KunciPengaturan[] = [
  "biaya_keanggotaan",
  "lama_berlaku_bulan",
  "batas_upload_mb",
  "rekening_bank",
  "rekening_nomor",
  "rekening_pemilik",
];

function angka(nilai: string | undefined, cadangan: string): number {
  const n = Number(nilai ?? cadangan);
  return Number.isFinite(n) && n >= 0 ? n : Number(cadangan);
}

/** Pengaturan yang dipakai formulir pendaftaran (biaya, batas unggah, rekening). Dibaca saat permintaan. */
export const ambilPengaturanDaftar = cache(async (): Promise<PengaturanDaftar> => {
  await connection();
  const baris = await getDb().select({ kunci: pengaturan.kunci, nilai: pengaturan.nilai }).from(pengaturan).where(inArray(pengaturan.kunci, KUNCI));
  const p = new Map(baris.map((b) => [b.kunci, b.nilai]));
  return {
    biaya: Math.round(angka(p.get("biaya_keanggotaan"), PENGATURAN_AWAL.biaya_keanggotaan)),
    lamaBerlakuBulan: Math.round(angka(p.get("lama_berlaku_bulan"), PENGATURAN_AWAL.lama_berlaku_bulan)),
    batasUnggahByte: batasUnggahEfektif(angka(p.get("batas_upload_mb"), PENGATURAN_AWAL.batas_upload_mb), batasKerasUnggah()),
    batasTotalByte: batasTotalKiriman(),
    rekening: {
      bank: p.get("rekening_bank")?.trim() ?? "",
      nomor: p.get("rekening_nomor")?.trim() ?? "",
      pemilik: p.get("rekening_pemilik")?.trim() ?? "",
    },
  };
});

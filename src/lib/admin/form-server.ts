// Pembantu Server Action panel admin: baca isian teks dari FormData, kenali galat duplikat MySQL, pesan gangguan umum.
import "server-only";
import { idDariParam } from "./aturan";

export const PESAN_GANGGUAN = "Terjadi gangguan saat menyimpan. Coba lagi sebentar lagi.";
export const PESAN_PERIKSA = "Ada isian yang perlu diperbaiki.";
export const PESAN_TIDAK_SAH = "Permintaan tidak valid. Muat ulang halaman lalu coba lagi.";

/** Nilai teks field (selain teks, mis. berkas, menjadi string kosong). */
export function teksForm(fd: FormData, kunci: string): string {
  const v = fd.get(kunci);
  return typeof v === "string" ? v : "";
}

/** Id dari field tersembunyi "id": undefined bila field tidak ada (buat baru), null bila rusak. */
export function idForm(fd: FormData, kunci = "id"): number | null | undefined {
  const v = teksForm(fd, kunci);
  if (!v) return undefined;
  return idDariParam(v);
}

/** True bila galat (atau penyebabnya) adalah ER_DUP_ENTRY MySQL. */
export function galatDuplikat(e: unknown): boolean {
  for (let g: unknown = e, i = 0; g && typeof g === "object" && i < 5; i++) {
    if ((g as { errno?: unknown }).errno === 1062) return true;
    g = (g as { cause?: unknown }).cause;
  }
  return false;
}

// Logika murni kompresi gambar di peramban (dipakai src/lib/kompresi-peramban.ts). Diuji tanpa kanvas:
// encoder disuntikkan sebagai fungsi.
import { TARGET_KOMPRESI_BYTE } from "./unggah";

/** Sisi terpanjang setelah diperkecil (piksel). */
export const SISI_MAKS = 1600;
/** Kualitas JPEG yang dicoba berurutan sampai hasil <= target. */
export const TANGGA_KUALITAS = [0.86, 0.78, 0.7, 0.62, 0.54, 0.46, 0.38, 0.3] as const;

/** Ukuran kanvas: sisi terpanjang paling besar `maks`, rasio dijaga, tidak pernah diperbesar. */
export function ukuranTarget(lebar: number, tinggi: number, maks: number = SISI_MAKS): { lebar: number; tinggi: number; diperkecil: boolean } {
  if (lebar <= 0 || tinggi <= 0) throw new Error("Ukuran gambar tidak valid.");
  const sisi = Math.max(lebar, tinggi);
  if (sisi <= maks) return { lebar, tinggi, diperkecil: false };
  const skala = maks / sisi;
  return { lebar: Math.max(1, Math.round(lebar * skala)), tinggi: Math.max(1, Math.round(tinggi * skala)), diperkecil: true };
}

/** Gambar perlu diproses bila lebih besar dari target atau sisi terpanjangnya melebihi batas. */
export function perluKompresi(g: { ukuran: number; lebar: number; tinggi: number }, target: number = TARGET_KOMPRESI_BYTE, maks: number = SISI_MAKS): boolean {
  return g.ukuran > target || Math.max(g.lebar, g.tinggi) > maks;
}

/**
 * Coba kualitas dari tinggi ke rendah; berhenti di hasil pertama yang <= target. Bila tidak ada yang mencapai
 * target, kembalikan hasil terkecil.
 */
export async function kompresBertahap<T extends { size: number }>(
  encode: (kualitas: number) => Promise<T>,
  target: number = TARGET_KOMPRESI_BYTE,
  tangga: readonly number[] = TANGGA_KUALITAS,
): Promise<{ hasil: T; kualitas: number }> {
  let terkecil: { hasil: T; kualitas: number } | null = null;
  for (const kualitas of tangga) {
    const hasil = await encode(kualitas);
    if (hasil.size <= target) return { hasil, kualitas };
    if (!terkecil || hasil.size < terkecil.hasil.size) terkecil = { hasil, kualitas };
  }
  if (!terkecil) throw new Error("Tangga kualitas kosong.");
  return terkecil;
}

/** Hasil kompresi dipakai hanya bila lebih kecil dari aslinya (gambar kecil yang sudah efisien dibiarkan). */
export function pilihLebihKecil<T extends { size: number }>(asli: T, hasil: T): T {
  return hasil.size < asli.size ? hasil : asli;
}

/** "foto saya.png" + jpg -> "foto saya.jpg". */
export function gantiEkstensi(nama: string, ekstensi: "jpg" | "png"): string {
  const dasar = nama.replace(/\.[^./\\]+$/, "") || "gambar";
  return `${dasar}.${ekstensi}`;
}

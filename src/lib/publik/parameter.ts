// Pembacaan searchParams halaman publik. Nilai dari URL tidak dipercaya: divalidasi dengan zod dan dibatasi.
import { z } from "zod";

export type SearchParams = Record<string, string | string[] | undefined>;

/** Nilai tunggal (parameter berulang diambil yang pertama). */
export function satu(sp: SearchParams, kunci: string): string | undefined {
  const v = sp[kunci];
  return Array.isArray(v) ? v[0] : v;
}

const skemaHalaman = z.coerce.number().int().min(1).max(10_000);

/** Nomor halaman >= 1; nilai rusak menjadi 1. */
export function nomorHalaman(nilai: string | undefined): number {
  const hasil = skemaHalaman.safeParse(nilai);
  return hasil.success ? hasil.data : 1;
}

/** Teks pencarian: dipangkas dan dibatasi 100 karakter. */
export function teksCari(nilai: string | undefined): string | undefined {
  const v = nilai?.trim().slice(0, 100);
  return v ? v : undefined;
}

/** Nilai enum dari URL; selain anggota daftar menjadi undefined. */
export function pilihan<const T extends readonly string[]>(nilai: string | undefined, daftar: T): T[number] | undefined {
  return nilai !== undefined && (daftar as readonly string[]).includes(nilai) ? (nilai as T[number]) : undefined;
}

/** Tahun empat digit yang masuk akal. */
export function tahunValid(nilai: string | undefined): number | undefined {
  const hasil = z.coerce.number().int().min(1900).max(2999).safeParse(nilai);
  return hasil.success ? hasil.data : undefined;
}

/** "Muat ... lainnya": jumlah halaman yang sudah dibuka (dibatasi supaya kueri tidak membengkak). */
export function jumlahMuat(nilai: string | undefined, maks = 20): number {
  return Math.min(nomorHalaman(nilai), maks);
}

/** Susun href dengan kueri, membuang nilai kosong. */
export function hrefDenganKueri(dasar: string, kueri: Record<string, string | number | undefined>): string {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(kueri)) if (v !== undefined && v !== "") p.set(k, String(v));
  const q = p.toString();
  return q ? `${dasar}?${q}` : dasar;
}

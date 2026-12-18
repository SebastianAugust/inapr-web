// Bagian murni direktori anggota (G4, P3): dipakai data.ts dan halaman, diuji di direktori.test.ts.
import { AREA_RISET } from "./konten";

/** Jumlah baris per halaman direktori (G4) dan di beranda (P3: "Sepuluh yang terbaru"). */
export const UKURAN_HALAMAN_DIREKTORI = 10;

/** Escape karakter wildcard LIKE MySQL (\, %, _) supaya input pencarian dibaca apa adanya. */
export function escapeLike(teks: string): string {
  return teks.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** Kolom JSON area riset bisa berisi data tak terduga; ambil string saja. */
export function bersihkanArea(area: unknown): string[] {
  return Array.isArray(area) ? area.filter((a): a is string => typeof a === "string") : [];
}

/** Urut jumlah anggota (terbanyak dulu), lalu urutan AREA_RISET, lalu abjad. */
export function urutkanArea(hitung: Map<string, number>): string[] {
  const posisi = (a: string) => {
    const i = (AREA_RISET as readonly string[]).indexOf(a);
    return i === -1 ? AREA_RISET.length : i;
  };
  return [...hitung.keys()].sort(
    (a, b) => (hitung.get(b) ?? 0) - (hitung.get(a) ?? 0) || posisi(a) - posisi(b) || a.localeCompare(b, "id"),
  );
}

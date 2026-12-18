// Validasi formulir kontak (G7) dan aturan pembatasan laju. Dipakai server action dan formulir klien; diuji di publik.test.ts.
import { z } from "zod";
import type { TOPIK_KONTAK } from "@/db/schema";

/**
 * Daftar topik ditulis ulang di sini (bukan diimpor dari schema) karena modul ini juga dipakai komponen klien;
 * schema menarik drizzle-orm ke bundel peramban. Kesamaannya dengan TOPIK_KONTAK dijaga tes.
 */
export const TOPIK = ["keanggotaan", "kegiatan", "kerja_sama", "lainnya"] as const satisfies ReadonlyArray<(typeof TOPIK_KONTAK)[number]>;

export const LABEL_TOPIK = {
  keanggotaan: "Keanggotaan",
  kegiatan: "Kegiatan",
  kerja_sama: "Kerja sama",
  lainnya: "Lainnya",
} as const satisfies Record<(typeof TOPIK_KONTAK)[number], string>;

/** Nama field honeypot: tersembunyi dari manusia, biasanya diisi bot. */
export const FIELD_HONEYPOT = "situs_web";

/** Paling banyak sekian pesan dari satu IP dalam jendela waktu berikut. */
export const BATAS_PESAN_PER_IP = 3;
export const JENDELA_BATAS_MENIT = 10;

const teks = (min: number, max: number, nama: string) =>
  z
    .string({ error: `${nama} wajib diisi.` })
    .trim()
    .min(1, `${nama} wajib diisi.`)
    .min(min, `${nama} minimal ${min} karakter.`)
    .max(max, `${nama} maksimal ${max} karakter.`);

export const skemaPesanKontak = z.object({
  nama: teks(2, 150, "Nama"),
  email: z
    .string({ error: "Email wajib diisi." })
    .trim()
    .toLowerCase()
    .min(1, "Email wajib diisi.")
    .max(254, "Email terlalu panjang.")
    .pipe(z.email("Format email belum benar.")),
  topik: z.enum(TOPIK, { error: "Pilih salah satu topik." }),
  pesan: teks(10, 5000, "Pesan"),
});

export type PesanKontak = z.infer<typeof skemaPesanKontak>;
export type FieldKontak = keyof PesanKontak;

export type HasilKontak =
  | { status: "awal" }
  | { status: "terkirim" }
  | { status: "galat"; pesan: string; galat?: Partial<Record<FieldKontak, string>>; nilai?: Partial<Record<FieldKontak, string>> };

/** Ubah FormData menjadi objek mentah untuk divalidasi. */
export function dariFormData(fd: FormData): Record<FieldKontak, string> & { honeypot: string } {
  const ambil = (k: string) => {
    const v = fd.get(k);
    return typeof v === "string" ? v : "";
  };
  return { nama: ambil("nama"), email: ambil("email"), topik: ambil("topik"), pesan: ambil("pesan"), honeypot: ambil(FIELD_HONEYPOT) };
}

const FIELD_KONTAK: readonly FieldKontak[] = ["nama", "email", "topik", "pesan"];

function fieldKontakValid(k: unknown): k is FieldKontak {
  return typeof k === "string" && (FIELD_KONTAK as readonly string[]).includes(k);
}

/** Pesan galat per field (pertama saja) dari hasil zod. */
export function galatPerField(error: z.ZodError): Partial<Record<FieldKontak, string>> {
  const hasil: Partial<Record<FieldKontak, string>> = {};
  for (const isu of error.issues) {
    const k = isu.path[0];
    if (fieldKontakValid(k) && !(k in hasil)) hasil[k] = isu.message;
  }
  return hasil;
}

export function masihDalamBatas(jumlahPesanTerakhir: number): boolean {
  return jumlahPesanTerakhir < BATAS_PESAN_PER_IP;
}

// Draf formulir pendaftaran di sessionStorage (tanpa berkas). Isi sessionStorage tidak dipercaya:
// diurai dengan zod yang toleran, nilai yang rusak diganti bawaan.
import { z } from "zod";
import { AREA_RISET_DAFTAR, skemaDataDiri, skemaProfil } from "./skema";

export const KUNCI_DRAF = "inapr:daftar:draf";
/** Ringkasan untuk halaman "Pendaftaran terkirim" (N3), dihapus setelah dibaca sekali. */
export const KUNCI_TERKIRIM = "inapr:daftar:terkirim";

export type Langkah = 1 | 2 | 3 | 4;

export type Draf = {
  langkah: Langkah;
  email: string;
  nama: string;
  institusi: string;
  telepon: string;
  areaRiset: string[];
  profilSingkat: string;
  tampilDiDirektori: boolean;
  setuju: boolean;
};

export const DRAF_KOSONG: Draf = {
  langkah: 1,
  email: "",
  nama: "",
  institusi: "",
  telepon: "",
  areaRiset: [],
  profilSingkat: "",
  // Tampil di direktori publik bersifat opt-in (N8: "(opsional)").
  tampilDiDirektori: false,
  setuju: false,
};

const teks = (maks: number) => z.string().max(maks).catch("");
const skemaDraf = z.object({
  langkah: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).catch(1),
  email: teks(254),
  nama: teks(300),
  institusi: teks(400),
  telepon: teks(40),
  areaRiset: z
    .array(z.string())
    .catch([])
    .transform((a) => AREA_RISET_DAFTAR.filter((x) => a.includes(x)) as string[]),
  profilSingkat: teks(2000),
  tampilDiDirektori: z.boolean().catch(false),
  setuju: z.boolean().catch(false),
});

/** Urai teks JSON dari sessionStorage menjadi draf yang aman dipakai. */
export function uraiDraf(json: string | null): Draf {
  if (!json) return DRAF_KOSONG;
  try {
    const h = skemaDraf.safeParse(JSON.parse(json));
    return h.success ? { ...DRAF_KOSONG, ...h.data } : DRAF_KOSONG;
  } catch {
    return DRAF_KOSONG;
  }
}

/** Langkah 1-3 yang sudah lengkap. Langkah 4 tidak pernah "lengkap" sebelum dikirim. */
export function langkahLengkap(d: Draf, berkas: { foto: boolean; bukti: boolean }): Record<1 | 2 | 3, boolean> {
  return {
    1: skemaDataDiri.safeParse(d).success,
    2: skemaProfil.safeParse(d).success && berkas.foto,
    3: berkas.bukti,
  };
}

/**
 * Langkah yang boleh dibuka: langkah tersimpan, tetapi tidak melewati langkah pertama yang belum lengkap.
 * Contoh: setelah muat ulang di langkah 4, berkas hilang (tidak disimpan), jadi pengguna kembali ke langkah 2.
 */
export function langkahBolehDibuka(d: Draf, berkas: { foto: boolean; bukti: boolean }): Langkah {
  const lengkap = langkahLengkap(d, berkas);
  for (const l of [1, 2, 3] as const) if (!lengkap[l] && l < d.langkah) return l;
  return d.langkah;
}

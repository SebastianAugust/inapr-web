// Aturan tampilan kegiatan di halaman publik (G2, G3, P3, E1).

export type WaktuKegiatan = {
  mulai: Date;
  selesai: Date | null;
  pendaftaranDitutup: Date | null;
  kuota: number | null;
};

export type StatusPendaftaranKegiatan = "dibuka" | "penuh" | "ditutup" | "selesai";

/** Kegiatan dianggap lewat setelah waktu selesai (atau waktu mulai bila selesai kosong). */
export function sudahLewat(k: Pick<WaktuKegiatan, "mulai" | "selesai">, sekarang: Date): boolean {
  return (k.selesai ?? k.mulai).getTime() < sekarang.getTime();
}

/**
 * Status pendaftaran: selesai (kegiatan lewat), ditutup (melewati batas pendaftaran, atau kegiatan sudah
 * dimulai bila batas kosong), penuh (kuota terisi), selain itu dibuka.
 */
export function statusPendaftaranKegiatan(k: WaktuKegiatan, jumlahPendaftar: number, sekarang: Date): StatusPendaftaranKegiatan {
  if (sudahLewat(k, sekarang)) return "selesai";
  const batas = k.pendaftaranDitutup ?? k.mulai;
  if (sekarang.getTime() >= batas.getTime()) return "ditutup";
  if (k.kuota !== null && jumlahPendaftar >= k.kuota) return "penuh";
  return "dibuka";
}

export const LABEL_JENIS_KEGIATAN = {
  webinar: "Webinar",
  seminar: "Seminar",
  workshop: "Workshop",
} as const;

export type JenisKegiatan = keyof typeof LABEL_JENIS_KEGIATAN;

export function jenisKegiatanValid(nilai: unknown): nilai is JenisKegiatan {
  return typeof nilai === "string" && Object.hasOwn(LABEL_JENIS_KEGIATAN, nilai);
}

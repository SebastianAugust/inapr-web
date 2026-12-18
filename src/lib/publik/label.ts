// Label tampilan untuk nilai enum konten publik.
import type { JENIS_PUBLIKASI, KATEGORI_BERITA } from "@/db/schema";

export const LABEL_KATEGORI_BERITA: Record<(typeof KATEGORI_BERITA)[number], string> = {
  berita: "Berita",
  kegiatan: "Kegiatan",
  pengumuman: "Pengumuman",
};

export const LABEL_JENIS_PUBLIKASI: Record<(typeof JENIS_PUBLIKASI)[number], string> = {
  prosiding: "Prosiding",
  jurnal: "Jurnal",
  buletin: "Buletin",
};

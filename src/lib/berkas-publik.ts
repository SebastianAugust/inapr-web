// Berkas unggahan admin yang memang publik (gambar kegiatan, sampul berita, PDF publikasi) dengan kunci
// "publik/<folder>/<acak>.<jenis>" di src/lib/storage, disajikan rute /media (server mengambil lalu mengalirkan; URL
// penyimpanan tidak pernah dikirim ke klien). Hanya berkas yang namanya mengikuti pola buatan server ini yang boleh
// dihapus (data contoh berisi placeholder).
import "server-only";
import { randomBytes } from "node:crypto";
import type { JenisBerkas } from "./pendaftaran/skema";
import { jenisKontenDariKunci, penyimpanan, type AliranBerkas } from "./storage";

export const FOLDER_PUBLIK = ["kegiatan", "berita", "publikasi"] as const;
export type FolderPublik = (typeof FOLDER_PUBLIK)[number];

const POLA_BUATAN = /^publik\/(kegiatan|berita|publikasi)\/[a-f0-9]{32}\.(jpg|png|pdf)$/;

export function pathPublikBuatan(rel: string): boolean {
  return POLA_BUATAN.test(rel);
}

/** Simpan berkas baru (tidak pernah menimpa). Mengembalikan path relatif yang disimpan di DB. */
export async function simpanBerkasPublik(isi: Uint8Array, folder: FolderPublik, jenis: JenisBerkas): Promise<string> {
  const rel = `publik/${folder}/${randomBytes(16).toString("hex")}.${jenis}`;
  await penyimpanan().simpan(rel, isi, jenisKontenDariKunci(rel));
  return rel;
}

/** Aliran berkas publik untuk rute /media. Null bila tidak ada, path bukan buatan server, atau penyimpanan gagal. */
export async function aliranBerkasPublik(rel: string): Promise<AliranBerkas | null> {
  if (!POLA_BUATAN.test(rel)) return null;
  try {
    return await penyimpanan().bacaAliran(rel);
  } catch (e) {
    console.error("[berkas-publik] gagal membaca:", e instanceof Error ? e.message : e);
    return null;
  }
}

/** Hapus berkas buatan server (berkas lama yang diganti, atau berkas baru bila transaksi gagal). Galat dicatat. */
export async function hapusBerkasPublik(rel: string | null | undefined): Promise<void> {
  if (!rel || !POLA_BUATAN.test(rel)) return;
  await penyimpanan()
    .hapus(rel)
    .catch((e: unknown) => console.error("[berkas-publik] gagal menghapus:", e instanceof Error ? e.message : e));
}

/** Ukuran berkas publik (B8 "PDF 3,2 MB"), null bila tidak ada atau path bukan berkas unggahan. */
export async function ukuranBerkasPublik(rel: string | null | undefined): Promise<number | null> {
  if (!rel || !POLA_BUATAN.test(rel)) return null;
  try {
    return await penyimpanan().ukuran(rel);
  } catch (e) {
    console.error("[berkas-publik] gagal membaca info:", e instanceof Error ? e.message : e);
    return null;
  }
}

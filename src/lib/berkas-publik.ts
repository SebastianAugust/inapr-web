// Penyimpanan berkas unggahan admin yang memang publik (gambar kegiatan, sampul berita, PDF publikasi) di
// UPLOAD_DIR/publik/<folder>/, disajikan rute /media. Nama berkas selalu acak; nama asli dari pengguna tidak dipakai.
// Hanya berkas yang namanya mengikuti pola buatan server ini yang boleh dihapus (data contoh berisi placeholder).
import "server-only";
import { randomBytes } from "node:crypto";
import { mkdir, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { getUploadDir } from "./env";
import type { JenisBerkas } from "./pendaftaran/skema";

export const FOLDER_PUBLIK = ["kegiatan", "berita", "publikasi"] as const;
export type FolderPublik = (typeof FOLDER_PUBLIK)[number];

const POLA_BUATAN = /^publik\/(kegiatan|berita|publikasi)\/[a-f0-9]{32}\.(jpg|png|pdf)$/;

function absolut(rel: string): string {
  if (!POLA_BUATAN.test(rel)) throw new Error("Path berkas publik tidak valid.");
  const dasar = path.resolve(getUploadDir(), "publik");
  const penuh = path.resolve(getUploadDir(), rel);
  if (!penuh.startsWith(dasar + path.sep)) throw new Error("Path berkas di luar folder publik.");
  return penuh;
}

/** Tulis berkas baru (flag wx: tidak pernah menimpa). Mengembalikan path relatif yang disimpan di DB. */
export async function simpanBerkasPublik(isi: Uint8Array, folder: FolderPublik, jenis: JenisBerkas): Promise<string> {
  const rel = `publik/${folder}/${randomBytes(16).toString("hex")}.${jenis}`;
  const penuh = absolut(rel);
  await mkdir(path.dirname(penuh), { recursive: true });
  await writeFile(penuh, isi, { flag: "wx", mode: 0o644 });
  return rel;
}

/** Hapus berkas buatan server (berkas lama yang diganti, atau berkas baru bila transaksi gagal). Galat diabaikan. */
export async function hapusBerkasPublik(rel: string | null | undefined): Promise<void> {
  if (!rel || !POLA_BUATAN.test(rel)) return;
  await unlink(absolut(rel)).catch(() => undefined);
}

/** Ukuran berkas publik (B8 "PDF 3,2 MB"), null bila tidak ada atau path bukan berkas unggahan. */
export async function ukuranBerkasPublik(rel: string | null | undefined): Promise<number | null> {
  if (!rel || !POLA_BUATAN.test(rel)) return null;
  try {
    return (await stat(absolut(rel))).size;
  } catch {
    return null;
  }
}

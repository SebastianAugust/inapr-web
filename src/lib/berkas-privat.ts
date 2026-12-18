// Penyimpanan berkas privat (foto anggota, bukti pembayaran, tanda tangan penandatangan) di UPLOAD_DIR, di luar folder public dan di luar
// UPLOAD_DIR/publik (yang disajikan rute /media). Nama berkas selalu acak; nama asli dari pengguna tidak dipakai.
import "server-only";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { getUploadDir } from "./env";
import type { JenisBerkas } from "./pendaftaran/skema";

export const FOLDER_PRIVAT = ["foto", "bukti", "ttd"] as const;
export type FolderPrivat = (typeof FOLDER_PRIVAT)[number];

/** Path relatif yang disimpan di DB, mis. "bukti/3f9c...e1.pdf". */
const POLA_PATH = /^(?:(?:foto|bukti)\/[a-f0-9]{32}\.(?:jpg|png|pdf)|ttd\/[a-f0-9]{32}\.png)$/;

export function pathPrivatValid(rel: string): boolean {
  return POLA_PATH.test(rel);
}

function absolut(rel: string): string {
  if (!pathPrivatValid(rel)) throw new Error("Path berkas tidak valid.");
  const dasar = path.resolve(getUploadDir());
  const penuh = path.resolve(dasar, rel);
  if (!penuh.startsWith(dasar + path.sep)) throw new Error("Path berkas di luar folder unggahan.");
  return penuh;
}

/** Tulis berkas dengan nama acak 128-bit; tidak pernah menimpa berkas lain (flag wx). Mengembalikan path relatif. */
export async function simpanBerkasPrivat(isi: Uint8Array, folder: FolderPrivat, jenis: JenisBerkas): Promise<string> {
  const rel = `${folder}/${randomBytes(16).toString("hex")}.${jenis}`;
  const penuh = absolut(rel);
  await mkdir(path.dirname(penuh), { recursive: true });
  await writeFile(penuh, isi, { flag: "wx", mode: 0o640 });
  return rel;
}

export async function bacaBerkasPrivat(rel: string): Promise<Buffer | null> {
  if (!pathPrivatValid(rel)) return null;
  try {
    return await readFile(absolut(rel));
  } catch {
    return null;
  }
}

/** Hapus berkas (dipakai saat transaksi gagal atau berkas lama diganti). Galat diabaikan. */
export async function hapusBerkasPrivat(rel: string | null | undefined): Promise<void> {
  if (!rel || !pathPrivatValid(rel)) return;
  await unlink(absolut(rel)).catch(() => undefined);
}

/** Ukuran dan jenis berkas privat (jenis dari ekstensi nama acak yang dibuat server sendiri). Null bila tidak ada. */
export async function infoBerkasPrivat(rel: string | null | undefined): Promise<{ ukuran: number; jenis: JenisBerkas } | null> {
  if (!rel || !pathPrivatValid(rel)) return null;
  try {
    const s = await stat(absolut(rel));
    return { ukuran: s.size, jenis: rel.slice(rel.lastIndexOf(".") + 1) as JenisBerkas };
  } catch {
    return null;
  }
}

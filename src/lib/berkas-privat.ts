// Berkas privat (foto anggota, bukti pembayaran, tanda tangan penandatangan) lewat src/lib/storage (driver lokal atau
// Vercel Blob). Tidak pernah disajikan langsung: hanya lewat route yang memeriksa sesi (admin/berkas, akun/foto) atau
// dibaca server untuk PDF. Nama berkas selalu acak; nama asli dari pengguna tidak dipakai.
import "server-only";
import { randomBytes } from "node:crypto";
import type { JenisBerkas } from "./pendaftaran/skema";
import { jenisKontenDariKunci, penyimpanan, type AliranBerkas } from "./storage";

export const FOLDER_PRIVAT = ["foto", "bukti", "ttd"] as const;
export type FolderPrivat = (typeof FOLDER_PRIVAT)[number];

/** Path relatif yang disimpan di DB, mis. "bukti/3f9c...e1.pdf". */
const POLA_PATH = /^(?:(?:foto|bukti)\/[a-f0-9]{32}\.(?:jpg|png|pdf)|ttd\/[a-f0-9]{32}\.png)$/;

export function pathPrivatValid(rel: string): boolean {
  return POLA_PATH.test(rel);
}

/** Simpan berkas dengan nama acak 128-bit; tidak pernah menimpa berkas lain. Mengembalikan path relatif. */
export async function simpanBerkasPrivat(isi: Uint8Array, folder: FolderPrivat, jenis: JenisBerkas): Promise<string> {
  const rel = `${folder}/${randomBytes(16).toString("hex")}.${jenis}`;
  if (!pathPrivatValid(rel)) throw new Error("Jenis berkas tidak diizinkan untuk folder ini.");
  await penyimpanan().simpan(rel, isi, jenisKontenDariKunci(rel));
  return rel;
}

/** Isi berkas (untuk PDF dan pemeriksaan). Null bila tidak ada atau penyimpanan gagal (galat dicatat). */
export async function bacaBerkasPrivat(rel: string): Promise<Uint8Array | null> {
  if (!pathPrivatValid(rel)) return null;
  try {
    return await penyimpanan().baca(rel);
  } catch (e) {
    console.error("[berkas-privat] gagal membaca:", e instanceof Error ? e.message : e);
    return null;
  }
}

/** Aliran berkas untuk route yang sudah memeriksa hak akses. Null bila tidak ada atau penyimpanan gagal. */
export async function aliranBerkasPrivat(rel: string): Promise<AliranBerkas | null> {
  if (!pathPrivatValid(rel)) return null;
  try {
    return await penyimpanan().bacaAliran(rel);
  } catch (e) {
    console.error("[berkas-privat] gagal membaca:", e instanceof Error ? e.message : e);
    return null;
  }
}

/** Hapus berkas (dipakai saat transaksi gagal atau berkas lama diganti). Galat dicatat lalu diabaikan. */
export async function hapusBerkasPrivat(rel: string | null | undefined): Promise<void> {
  if (!rel || !pathPrivatValid(rel)) return;
  await penyimpanan()
    .hapus(rel)
    .catch((e: unknown) => console.error("[berkas-privat] gagal menghapus:", e instanceof Error ? e.message : e));
}

/** Ukuran dan jenis berkas privat (jenis dari ekstensi nama acak yang dibuat server sendiri). Null bila tidak ada. */
export async function infoBerkasPrivat(rel: string | null | undefined): Promise<{ ukuran: number; jenis: JenisBerkas } | null> {
  if (!rel || !pathPrivatValid(rel)) return null;
  try {
    const ukuran = await penyimpanan().ukuran(rel);
    return ukuran === null ? null : { ukuran, jenis: rel.slice(rel.lastIndexOf(".") + 1) as JenisBerkas };
  } catch (e) {
    console.error("[berkas-privat] gagal membaca info:", e instanceof Error ? e.message : e);
    return null;
  }
}

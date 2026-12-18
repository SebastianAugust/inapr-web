// Pemeriksaan berkas yang diunggah admin (sampul berita, gambar kegiatan, PDF publikasi, tanda tangan) di server:
// ukuran menurut pengaturan `batas_upload_mb` (tidak pernah melebihi batas keras server: 5 MB lokal, 4 MB Vercel Blob) dan jenis menurut isi berkas
// (magic bytes), bukan nama atau MIME dari peramban.
import "server-only";
import { eq } from "drizzle-orm";
import type { Db } from "@/db";
import { pengaturan } from "@/db/schema";
import { batasUnggahEfektif, jenisDariMagic, type JenisBerkas } from "@/lib/pendaftaran/skema";
import { PENGATURAN_AWAL } from "@/lib/pengaturan";
import { batasKerasUnggah } from "@/lib/storage/batas";
import { formatUkuran } from "@/lib/unggah";

export type BerkasMasuk = { isi: Uint8Array; jenis: JenisBerkas; ukuran: number };
export type HasilUnggahan = { status: "kosong" } | { status: "ok"; berkas: BerkasMasuk } | { status: "galat"; pesan: string };

const LABEL: Record<JenisBerkas, string> = { jpg: "JPG", png: "PNG", pdf: "PDF" };

function daftarLabel(boleh: readonly JenisBerkas[]): string {
  const l = boleh.map((j) => LABEL[j]);
  return l.length <= 1 ? (l[0] ?? "") : `${l.slice(0, -1).join(", ")} atau ${l.at(-1)}`;
}

/** Batas unggah yang berlaku sekarang (byte). */
export async function batasUnggahSaatIni(db: Db): Promise<number> {
  const [b] = await db.select({ nilai: pengaturan.nilai }).from(pengaturan).where(eq(pengaturan.kunci, "batas_upload_mb")).limit(1);
  const n = Number(b?.nilai ?? PENGATURAN_AWAL.batas_upload_mb);
  return batasUnggahEfektif(Number.isFinite(n) ? n : Number(PENGATURAN_AWAL.batas_upload_mb), batasKerasUnggah());
}

/** Periksa satu field berkas dari FormData. Field kosong (tidak memilih berkas) = "kosong". */
export async function bacaUnggahan(
  nilai: FormDataEntryValue | null,
  opsi: { boleh: readonly JenisBerkas[]; batasByte: number; nama: string },
): Promise<HasilUnggahan> {
  if (!(nilai instanceof File) || nilai.size === 0) return { status: "kosong" };
  if (nilai.size > opsi.batasByte) {
    return { status: "galat", pesan: `${opsi.nama} terlalu besar (${formatUkuran(nilai.size)}). Maksimal ${formatUkuran(opsi.batasByte)}.` };
  }
  const isi = new Uint8Array(await nilai.arrayBuffer());
  const jenis = jenisDariMagic(isi.subarray(0, 8));
  if (!jenis || !opsi.boleh.includes(jenis)) {
    return { status: "galat", pesan: `Jenis berkas ${opsi.nama.toLowerCase()} tidak didukung. Gunakan ${daftarLabel(opsi.boleh)}.` };
  }
  return { status: "ok", berkas: { isi, jenis, ukuran: isi.byteLength } };
}

import { getDb } from "@/db";
import { namaBerkasSertifikat } from "@/lib/sertifikat/aturan";
import { bukaTokenUnduh, pdfSertifikat, sertifikatDenganKode } from "@/lib/sertifikat/layanan";
import { responsPdf } from "@/lib/sertifikat/respons";

/** Membuat PDF (pdf-lib + font tersemat) dan membaca foto dari penyimpanan: beri waktu lebih dari bawaan platform. */
export const maxDuration = 30;

/**
 * Unduh PDF sertifikat tepat setelah klaim (N6 "Unduh PDF"), tanpa masuk. Token bertanda tangan berisi kode dan
 * batas waktu (satu jam); setelah itu anggota mengunduh dari halaman anggota.
 */
export async function GET(request: Request) {
  const kode = bukaTokenUnduh(new URL(request.url).searchParams.get("t"));
  if (!kode) return new Response("Tautan unduh tidak berlaku atau sudah kedaluwarsa. Unduh sertifikat dari halaman anggota.", { status: 410, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  const db = getDb();
  const d = await sertifikatDenganKode(db, kode);
  if (!d) return new Response("Sertifikat tidak ditemukan.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  return responsPdf(await pdfSertifikat(db, d), namaBerkasSertifikat(d.judulKegiatan));
}

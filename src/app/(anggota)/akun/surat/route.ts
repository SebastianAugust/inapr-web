import { getDb } from "@/db";
import { pdfSuratSambutan } from "@/lib/anggota/dokumen";
import { wajibAnggota } from "@/lib/auth/penjaga";
import { responsPdf } from "@/lib/sertifikat/respons";

/** Membuat PDF (pdf-lib + font tersemat) dan membaca foto dari penyimpanan: beri waktu lebih dari bawaan platform. */
export const maxDuration = 30;

/** Unduh surat sambutan PDF (H2 "Surat sambutan") milik anggota yang sedang masuk. Belum masuk: diarahkan ke /masuk. */
export async function GET() {
  const a = await wajibAnggota();
  const hasil = await pdfSuratSambutan(getDb(), a.id);
  if (!hasil) return new Response("Surat sambutan belum tersedia.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  return responsPdf(hasil.pdf, `surat-sambutan-inapr-${hasil.nomor}.pdf`);
}

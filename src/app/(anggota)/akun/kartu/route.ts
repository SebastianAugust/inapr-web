import { getDb } from "@/db";
import { wajibAnggota } from "@/lib/auth/penjaga";
import { pdfKartu } from "@/lib/sertifikat/layanan";
import { responsPdf } from "@/lib/sertifikat/respons";

/** Membuat PDF (pdf-lib + font tersemat) dan membaca foto dari penyimpanan: beri waktu lebih dari bawaan platform. */
export const maxDuration = 30;

/** Unduh kartu anggota PDF (N5) milik anggota yang sedang masuk. Belum masuk: diarahkan ke /masuk. */
export async function GET() {
  const a = await wajibAnggota();
  const hasil = await pdfKartu(getDb(), a.id);
  if (!hasil) return new Response("Kartu anggota belum tersedia.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });
  return responsPdf(hasil.pdf, `kartu-anggota-inapr-${hasil.nomor}.pdf`);
}

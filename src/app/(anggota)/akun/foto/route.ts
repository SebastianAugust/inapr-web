import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { anggota } from "@/db/schema";
import { wajibAnggota } from "@/lib/auth/penjaga";
import { aliranBerkasPrivat } from "@/lib/berkas-privat";
import { jenisDariMagic, MIME_JENIS } from "@/lib/pendaftaran/skema";
import { intipAliran } from "@/lib/storage/aliran";

const TAJUK = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex, nofollow" };

/**
 * Foto kartu milik anggota yang sedang masuk (pratinjau kartu H2). Hanya JPG/PNG; tanpa parameter, jadi tidak bisa
 * dipakai membuka foto orang lain. Diambil dari penyimpanan di server lalu dialirkan.
 */
export async function GET() {
  const a = await wajibAnggota();
  const [baris] = await getDb().select({ fotoPath: anggota.fotoPath }).from(anggota).where(eq(anggota.id, a.id)).limit(1);
  const berkas = baris?.fotoPath ? await aliranBerkasPrivat(baris.fotoPath) : null;
  if (!berkas) return new Response("Tidak ditemukan.", { status: 404, headers: TAJUK });
  const { kepala, aliran } = await intipAliran(berkas.aliran, 8);
  const jenis = jenisDariMagic(kepala);
  if (jenis !== "jpg" && jenis !== "png") {
    await aliran.cancel();
    return new Response("Tidak ditemukan.", { status: 404, headers: TAJUK });
  }
  return new Response(aliran, {
    headers: {
      ...TAJUK,
      "Content-Type": MIME_JENIS[jenis],
      "Content-Length": String(berkas.ukuran),
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}

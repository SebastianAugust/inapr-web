import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { anggota } from "@/db/schema";
import { wajibAnggota } from "@/lib/auth/penjaga";
import { bacaBerkasPrivat } from "@/lib/berkas-privat";
import { jenisDariMagic, MIME_JENIS } from "@/lib/pendaftaran/skema";

const TAJUK = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex, nofollow" };

/** Foto kartu milik anggota yang sedang masuk (pratinjau kartu H2). Hanya JPG/PNG; tanpa parameter, jadi tidak bisa dipakai membuka foto orang lain. */
export async function GET() {
  const a = await wajibAnggota();
  const [baris] = await getDb().select({ fotoPath: anggota.fotoPath }).from(anggota).where(eq(anggota.id, a.id)).limit(1);
  const isi = baris?.fotoPath ? await bacaBerkasPrivat(baris.fotoPath) : null;
  const jenis = isi ? jenisDariMagic(isi.subarray(0, 8)) : null;
  if (!isi || (jenis !== "jpg" && jenis !== "png")) return new Response("Tidak ditemukan.", { status: 404, headers: TAJUK });
  return new Response(new Uint8Array(isi), {
    headers: {
      ...TAJUK,
      "Content-Type": MIME_JENIS[jenis],
      "Content-Length": String(isi.byteLength),
      "Content-Security-Policy": "default-src 'none'; sandbox",
    },
  });
}

import { adminSaatIni } from "@/lib/auth/penjaga";
import { aliranBerkasPrivat, pathPrivatValid } from "@/lib/berkas-privat";
import { jenisDariMagic, MIME_JENIS } from "@/lib/pendaftaran/skema";
import { intipAliran } from "@/lib/storage/aliran";

const TAJUK_DASAR = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
};

/**
 * Foto anggota dan bukti pembayaran, HANYA untuk admin yang masuk (dipakai B2 Periksa pendaftaran). Satu-satunya jalan
 * membuka berkas privat: akses dicek di server setiap permintaan, berkas diambil dari penyimpanan (lokal atau Vercel
 * Blob) di server lalu dialirkan; URL penyimpanan tidak pernah dikirim ke klien. Jenis konten dari isi (magic bytes).
 */
export async function GET(_req: Request, ctx: RouteContext<"/admin/berkas/[...jalur]">) {
  const admin = await adminSaatIni();
  if (!admin) return new Response("Perlu masuk sebagai admin.", { status: 401, headers: TAJUK_DASAR });

  const rel = (await ctx.params).jalur.join("/");
  if (!pathPrivatValid(rel)) return new Response("Tidak ditemukan.", { status: 404, headers: TAJUK_DASAR });
  const berkas = await aliranBerkasPrivat(rel);
  if (!berkas) return new Response("Tidak ditemukan.", { status: 404, headers: TAJUK_DASAR });
  const { kepala, aliran } = await intipAliran(berkas.aliran, 8);
  const jenis = jenisDariMagic(kepala);
  if (!jenis) {
    await aliran.cancel();
    return new Response("Tidak ditemukan.", { status: 404, headers: TAJUK_DASAR });
  }

  return new Response(aliran, {
    headers: {
      ...TAJUK_DASAR,
      "Content-Type": MIME_JENIS[jenis],
      "Content-Length": String(berkas.ukuran),
      "Content-Disposition": `inline; filename="${rel.split("/").pop()}"`,
      // Gambar dari pengguna dikunci tanpa skrip. PDF tidak diberi "sandbox" karena penampil PDF peramban
      // menolak dokumen ber-sandbox; isinya tetap PDF asli (magic bytes) dan disajikan dengan nosniff.
      ...(jenis === "pdf" ? {} : { "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox" }),
    },
  });
}

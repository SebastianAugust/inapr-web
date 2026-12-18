import { adminSaatIni } from "@/lib/auth/penjaga";
import { bacaBerkasPrivat, pathPrivatValid } from "@/lib/berkas-privat";
import { jenisDariMagic, MIME_JENIS } from "@/lib/pendaftaran/skema";

const TAJUK_DASAR = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
  "X-Robots-Tag": "noindex, nofollow",
};

/**
 * Foto anggota dan bukti pembayaran, HANYA untuk admin yang masuk (dipakai B2 Periksa pendaftaran).
 * Akses dicek di server setiap permintaan; jenis konten diambil dari isi berkas (magic bytes), bukan ekstensi.
 */
export async function GET(_req: Request, ctx: RouteContext<"/admin/berkas/[...jalur]">) {
  const admin = await adminSaatIni();
  if (!admin) return new Response("Perlu masuk sebagai admin.", { status: 401, headers: TAJUK_DASAR });

  const rel = (await ctx.params).jalur.join("/");
  if (!pathPrivatValid(rel)) return new Response("Tidak ditemukan.", { status: 404, headers: TAJUK_DASAR });
  const isi = await bacaBerkasPrivat(rel);
  const jenis = isi ? jenisDariMagic(isi.subarray(0, 8)) : null;
  if (!isi || !jenis) return new Response("Tidak ditemukan.", { status: 404, headers: TAJUK_DASAR });

  return new Response(new Uint8Array(isi), {
    headers: {
      ...TAJUK_DASAR,
      "Content-Type": MIME_JENIS[jenis],
      "Content-Length": String(isi.byteLength),
      "Content-Disposition": `inline; filename="${rel.split("/").pop()}"`,
      // Gambar dari pengguna dikunci tanpa skrip. PDF tidak diberi "sandbox" karena penampil PDF peramban
      // menolak dokumen ber-sandbox; isinya tetap PDF asli (magic bytes) dan disajikan dengan nosniff.
      ...(jenis === "pdf" ? {} : { "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox" }),
    },
  });
}

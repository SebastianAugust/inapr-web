// Menyajikan berkas unggahan yang memang publik (poster kegiatan, sampul berita, PDF publikasi) dari penyimpanan
// (folder lokal atau Vercel Blob): server mengambil lalu mengalirkan, URL penyimpanan tidak pernah dikirim ke klien.
// Hanya kunci "publik/<folder>/<acak>.<jenis>" buatan server; berkas privat (bukti bayar, foto anggota) TIDAK pernah
// disajikan di sini.
import { aliranBerkasPublik } from "@/lib/berkas-publik";
import { berkasPublikValid } from "@/lib/publik/tautan";

const JENIS: Record<string, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  pdf: "application/pdf",
};

const tidakAda = () => new Response("Tidak ditemukan", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(_req: Request, ctx: RouteContext<"/media/[...jalur]">) {
  const { jalur } = await ctx.params;
  const relatif = jalur.join("/");
  if (!berkasPublikValid(relatif)) return tidakAda();

  const berkas = await aliranBerkasPublik(relatif);
  if (!berkas) return tidakAda();
  const ext = relatif.slice(relatif.lastIndexOf(".") + 1);
  return new Response(berkas.aliran, {
    headers: {
      "Content-Type": JENIS[ext] ?? "application/octet-stream",
      "Content-Length": String(berkas.ukuran),
      "Cache-Control": "public, max-age=3600",
      "X-Content-Type-Options": "nosniff",
      ...(ext === "pdf" ? { "Content-Disposition": `inline; filename="${relatif.split("/").pop()}"` } : {}),
    },
  });
}

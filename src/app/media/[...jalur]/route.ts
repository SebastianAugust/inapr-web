// Menyajikan berkas unggahan yang memang publik (poster kegiatan, sampul berita, PDF publikasi/dokumen) dari
// <UPLOAD_DIR>/publik/. Berkas lain di folder unggahan (bukti bayar, foto anggota) TIDAK pernah disajikan di sini.
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { getUploadDir } from "@/lib/env";
import { berkasPublikValid } from "@/lib/publik/tautan";

const JENIS: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".pdf": "application/pdf",
};

const tidakAda = () => new Response("Tidak ditemukan", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });

export async function GET(_req: Request, ctx: RouteContext<"/media/[...jalur]">) {
  const { jalur } = await ctx.params;
  const relatif = jalur.join("/");
  if (!berkasPublikValid(relatif)) return tidakAda();

  const akar = path.resolve(getUploadDir(), "publik");
  const lengkap = path.resolve(getUploadDir(), relatif);
  // Lapisan kedua setelah pola: hasil resolve harus tetap di dalam folder publik.
  if (!lengkap.startsWith(akar + path.sep)) return tidakAda();

  try {
    const info = await stat(lengkap);
    if (!info.isFile()) return tidakAda();
    const isi = await readFile(lengkap);
    const ext = path.extname(lengkap).toLowerCase();
    return new Response(isi, {
      headers: {
        "Content-Type": JENIS[ext] ?? "application/octet-stream",
        "Content-Length": String(info.size),
        "Cache-Control": "public, max-age=3600",
        "X-Content-Type-Options": "nosniff",
        ...(ext === ".pdf" ? { "Content-Disposition": `inline; filename="${path.basename(lengkap)}"` } : {}),
      },
    });
  } catch {
    return tidakAda();
  }
}

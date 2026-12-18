import { getDb } from "@/db";
import { wajibAnggota } from "@/lib/auth/penjaga";
import { namaBerkasSertifikat, normalkanKodeSertifikat } from "@/lib/sertifikat/aturan";
import { pdfSertifikat, sertifikatDenganKode } from "@/lib/sertifikat/layanan";
import { responsPdf } from "@/lib/sertifikat/respons";

/** Membuat PDF (pdf-lib + font tersemat) dan membaca foto dari penyimpanan: beri waktu lebih dari bawaan platform. */
export const maxDuration = 30;

const TIDAK_ADA = () => new Response("Sertifikat tidak ditemukan.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });

/** Unduh sertifikat PDF milik anggota yang sedang masuk. Sertifikat milik orang lain dijawab "tidak ditemukan". */
export async function GET(_req: Request, ctx: RouteContext<"/akun/sertifikat/[kode]">) {
  const a = await wajibAnggota();
  const kode = normalkanKodeSertifikat((await ctx.params).kode);
  if (!kode) return TIDAK_ADA();
  const db = getDb();
  const d = await sertifikatDenganKode(db, kode);
  if (!d || d.anggotaId !== a.id) return TIDAK_ADA();
  return responsPdf(await pdfSertifikat(db, d), namaBerkasSertifikat(d.judulKegiatan));
}

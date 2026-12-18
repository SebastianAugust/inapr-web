// Dokumen PDF milik anggota selain kartu dan sertifikat: surat sambutan (lampiran M1, tombol H2).
import "server-only";
import { eq } from "drizzle-orm";
import type { Db } from "@/db";
import { anggota } from "@/db/schema";
import { buatSuratPdf } from "@/lib/pdf/surat";
import { penandatangan } from "@/lib/sertifikat/layanan";

export const NAMA_BERKAS_KARTU = "kartu-anggota.pdf";
export const NAMA_BERKAS_SURAT = "surat-sambutan.pdf";

/** PDF surat sambutan anggota yang sudah disetujui; null bila belum disetujui. */
export async function pdfSuratSambutan(db: Db, anggotaId: number): Promise<{ pdf: Uint8Array; nomor: string } | null> {
  const [a] = await db
    .select({
      nama: anggota.nama,
      institusi: anggota.institusi,
      nomorAnggota: anggota.nomorAnggota,
      disetujuiPada: anggota.disetujuiPada,
      berlakuSampai: anggota.berlakuSampai,
      status: anggota.statusPendaftaran,
    })
    .from(anggota)
    .where(eq(anggota.id, anggotaId))
    .limit(1);
  if (!a || a.status !== "disetujui" || !a.nomorAnggota || !a.berlakuSampai || !a.disetujuiPada) return null;
  const pdf = await buatSuratPdf({
    nama: a.nama,
    institusi: a.institusi,
    nomorAnggota: a.nomorAnggota,
    disetujuiPada: a.disetujuiPada,
    berlakuSampai: a.berlakuSampai,
    penandatangan: await penandatangan(db),
  });
  return { pdf, nomor: a.nomorAnggota };
}

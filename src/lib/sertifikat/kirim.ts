// Kirim email "Sertifikat [Judul] sudah terbit" (M3) dengan PDF terlampir. Dipanggil lewat after() setelah klaim
// (N6) atau penerbitan massal (B3); kegagalan hanya dicatat di log (sertifikat tetap bisa diunduh dari halaman anggota).
import "server-only";
import type { Db } from "@/db";
import { emailSertifikat } from "@/emails/kegiatan";
import { kirimEmail } from "@/lib/email";
import { getSiteUrl } from "@/lib/env";
import { namaBerkasSertifikat } from "./aturan";
import { pdfSertifikat, sertifikatDenganKode } from "./layanan";

export async function kirimEmailSertifikat(db: Db, kode: string): Promise<void> {
  try {
    const d = await sertifikatDenganKode(db, kode);
    if (!d) return;
    const pdf = await pdfSertifikat(db, d);
    const namaBerkas = namaBerkasSertifikat(d.judulKegiatan);
    const situs = getSiteUrl();
    const isi = emailSertifikat({
      nama: d.nama,
      judul: d.judulKegiatan,
      kode: d.kode,
      namaBerkas,
      ukuranByte: pdf.byteLength,
      teksVerifikasi: `${situs.replace(/^https?:\/\//, "")}/sertifikat`,
      tautanAkun: `${situs}/akun`,
    });
    await kirimEmail({ ke: d.email, ...isi, lampiran: [{ nama: namaBerkas, isi: pdf, jenis: "application/pdf" }] });
  } catch (e) {
    console.error("[email] gagal mengirim sertifikat:", e instanceof Error ? e.message : e);
  }
}

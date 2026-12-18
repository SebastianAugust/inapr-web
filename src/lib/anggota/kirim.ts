// Pengiriman email keanggotaan yang butuh lampiran PDF: sambutan (M1, kartu + surat) dan hasil perpanjangan.
// Dipanggil SETELAH transaksi keputusan selesai. PDF yang gagal dibuat tidak menggagalkan email (dikirim tanpa
// lampiran, anggota tetap bisa mengunduh dari halaman anggota); kegagalan kirim email dilempar ke pemanggil.
import "server-only";
import { eq } from "drizzle-orm";
import type { Db } from "@/db";
import { anggota } from "@/db/schema";
import { emailPerpanjanganDiterima, emailPerpanjanganDitolak, emailSambutan } from "@/emails/keanggotaan";
import { kirimEmail, type PesanEmail } from "@/lib/email";
import { getSiteUrl } from "@/lib/env";
import { bacaAturanKeanggotaan } from "@/lib/pengaturan-db";
import { pdfKartu } from "@/lib/sertifikat/layanan";
import { NAMA_BERKAS_KARTU, NAMA_BERKAS_SURAT, pdfSuratSambutan } from "./dokumen";

type Lampiran = NonNullable<PesanEmail["lampiran"]>[number];

async function cobaPdf(nama: string, buat: () => Promise<{ pdf: Uint8Array } | null>, konteks: string): Promise<Lampiran | null> {
  try {
    const h = await buat();
    return h ? { nama, isi: h.pdf, jenis: "application/pdf" } : null;
  } catch (e) {
    console.error(`[email] PDF ${konteks} gagal dibuat:`, e instanceof Error ? e.message : e);
    return null;
  }
}

async function dataAnggota(db: Db, anggotaId: number) {
  const [a] = await db
    .select({ nama: anggota.nama, email: anggota.email, nomorAnggota: anggota.nomorAnggota, berlakuSampai: anggota.berlakuSampai })
    .from(anggota)
    .where(eq(anggota.id, anggotaId))
    .limit(1);
  if (!a?.nomorAnggota || !a.berlakuSampai) throw new Error(`Anggota ${anggotaId} belum punya nomor/masa berlaku.`);
  return { ...a, nomorAnggota: a.nomorAnggota, berlakuSampai: a.berlakuSampai };
}

/** M1 "Selamat bergabung di INAPR" dengan kartu-anggota.pdf dan surat-sambutan.pdf terlampir. */
export async function kirimEmailSambutan(db: Db, anggotaId: number): Promise<void> {
  const a = await dataAnggota(db, anggotaId);
  const aturan = await bacaAturanKeanggotaan(db);
  const lampiran = (
    await Promise.all([
      cobaPdf(NAMA_BERKAS_KARTU, () => pdfKartu(db, anggotaId), "kartu"),
      cobaPdf(NAMA_BERKAS_SURAT, () => pdfSuratSambutan(db, anggotaId), "surat sambutan"),
    ])
  ).filter((l): l is Lampiran => l !== null);
  const isi = emailSambutan({
    nama: a.nama,
    nomorAnggota: a.nomorAnggota,
    berlakuSampai: a.berlakuSampai,
    tautanMasuk: `${getSiteUrl()}/masuk`,
    penandatangan: aturan.penandatangan,
    lampiran: lampiran.map((l) => ({ nama: l.nama, ukuranByte: l.isi.byteLength })),
  });
  await kirimEmail({ ke: a.email, ...isi, lampiran });
}

/** Perpanjangan diterima: masa berlaku baru + kartu baru terlampir. */
export async function kirimEmailPerpanjanganDiterima(db: Db, anggotaId: number): Promise<void> {
  const a = await dataAnggota(db, anggotaId);
  const kartu = await cobaPdf(NAMA_BERKAS_KARTU, () => pdfKartu(db, anggotaId), "kartu");
  const lampiran = kartu ? [kartu] : [];
  const isi = emailPerpanjanganDiterima({
    nama: a.nama,
    nomorAnggota: a.nomorAnggota,
    berlakuSampai: a.berlakuSampai,
    tautanAkun: `${getSiteUrl()}/akun`,
    lampiran: lampiran.map((l) => ({ nama: l.nama, ukuranByte: l.isi.byteLength })),
  });
  await kirimEmail({ ke: a.email, ...isi, lampiran });
}

/** Perpanjangan ditolak dengan alasan. */
export async function kirimEmailPerpanjanganDitolak(db: Db, anggotaId: number, alasan: string): Promise<void> {
  const [a] = await db.select({ nama: anggota.nama, email: anggota.email }).from(anggota).where(eq(anggota.id, anggotaId)).limit(1);
  if (!a) throw new Error(`Anggota ${anggotaId} tidak ditemukan.`);
  await kirimEmail({ ke: a.email, ...emailPerpanjanganDitolak({ nama: a.nama, alasan, tautanPerpanjang: `${getSiteUrl()}/akun/perpanjang` }) });
}

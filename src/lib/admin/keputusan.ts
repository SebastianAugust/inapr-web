// Keputusan admin yang mengubah status keanggotaan: setujui/tolak pendaftaran (B2) dan terima/tolak pembayaran
// perpanjangan (B9). Setiap keputusan berjalan dalam SATU transaksi bersama log auditnya; baris anggota dan
// pembayaran dikunci (FOR UPDATE) sehingga dua admin yang menekan tombol bersamaan tidak menghasilkan dua keputusan.
// Email dikirim pemanggil SETELAH transaksi selesai (jalankanTransaksi bisa mengulang transaksi saat deadlock).
import "server-only";
import { and, desc, eq } from "drizzle-orm";
import type { Db } from "@/db";
import { anggota, counterNomor, pembayaran } from "@/db/schema";
import { jalankanTransaksi, type Transaksi } from "@/db/transaksi";
import { AKSI_AUDIT, catatAudit } from "@/lib/audit";
import { hitungBerlakuSampai, hitungPerpanjangan } from "@/lib/domain/keanggotaan";
import { buatNomorAnggota, formatNomorAnggota, ITERASI_MAKS } from "@/lib/domain/nomor-anggota";
import { tanggalJakarta, type TanggalKalender } from "@/lib/domain/tanggal";
import { bacaAturanKeanggotaan } from "@/lib/pengaturan-db";

/** Keputusan ditolak karena keadaan data (sudah diputuskan, tidak ditemukan). Pesannya aman ditampilkan ke admin. */
export class GagalKeputusan extends Error {}

export const ALASAN_MAKS = 1000;

export type HasilSetuju = {
  anggotaId: number;
  nama: string;
  email: string;
  nomorAnggota: string;
  berlakuSampai: TanggalKalender;
  disetujuiPada: Date;
  pembayaranId: number;
};

/**
 * Setujui pendaftaran `menunggu`: terbitkan nomor anggota (counter harian), isi disetujui_pada/oleh, hitung
 * berlaku_sampai dari tanggal persetujuan + lama_berlaku_bulan (pengaturan), tandai pembayaran pendaftaran diterima,
 * dan catat audit. Semua atau tidak sama sekali.
 */
export async function setujuiPendaftaran(
  db: Db,
  a: { anggotaId: number; adminId: number; sekarang?: Date },
): Promise<HasilSetuju> {
  const sekarang = a.sekarang ?? new Date();
  return jalankanTransaksi(db, async (tx) => {
    const [calon] = await tx
      .select({ id: anggota.id, nama: anggota.nama, email: anggota.email, status: anggota.statusPendaftaran })
      .from(anggota)
      .where(eq(anggota.id, a.anggotaId))
      .for("update");
    if (!calon) throw new GagalKeputusan("Pendaftaran tidak ditemukan.");
    if (calon.status !== "menunggu") throw new GagalKeputusan("Pendaftaran ini sudah diputuskan sebelumnya.");

    const [bayar] = await tx
      .select({ id: pembayaran.id })
      .from(pembayaran)
      .where(and(eq(pembayaran.anggotaId, calon.id), eq(pembayaran.jenis, "daftar"), eq(pembayaran.status, "menunggu")))
      .orderBy(desc(pembayaran.dibuatPada), desc(pembayaran.id))
      .limit(1)
      .for("update");
    if (!bayar) throw new GagalKeputusan("Pembayaran pendaftaran yang menunggu tidak ditemukan.");

    const aturan = await bacaAturanKeanggotaan(tx);
    const nomorAnggota = await buatNomorAnggota(tx, sekarang);
    const berlakuSampai = hitungBerlakuSampai(sekarang, aturan.lamaBerlakuBulan);

    await tx
      .update(anggota)
      .set({
        statusPendaftaran: "disetujui",
        nomorAnggota,
        disetujuiPada: sekarang,
        disetujuiOleh: a.adminId,
        berlakuSampai,
        alasanPenolakan: null,
      })
      .where(and(eq(anggota.id, calon.id), eq(anggota.statusPendaftaran, "menunggu")));
    await tx
      .update(pembayaran)
      .set({ status: "diterima", diperiksaOleh: a.adminId, diperiksaPada: sekarang })
      .where(eq(pembayaran.id, bayar.id));
    await catatAudit(
      a.adminId,
      AKSI_AUDIT.pendaftaranSetujui,
      `anggota:${calon.id}`,
      { nomorAnggota, berlakuSampai, lamaBerlakuBulan: aturan.lamaBerlakuBulan, pembayaranId: bayar.id },
      tx,
    );
    return { anggotaId: calon.id, nama: calon.nama, email: calon.email, nomorAnggota, berlakuSampai, disetujuiPada: sekarang, pembayaranId: bayar.id };
  });
}

/** Tolak pendaftaran `menunggu` dengan alasan (dikirim ke pendaftar); pembayaran pendaftarannya ikut ditolak. */
export async function tolakPendaftaran(
  db: Db,
  a: { anggotaId: number; adminId: number; alasan: string; sekarang?: Date },
): Promise<{ anggotaId: number; nama: string; email: string }> {
  const sekarang = a.sekarang ?? new Date();
  const alasan = a.alasan.trim();
  if (!alasan) throw new GagalKeputusan("Tulis alasan penolakan. Alasan ini dikirim ke pendaftar.");
  return jalankanTransaksi(db, async (tx) => {
    const [calon] = await tx
      .select({ id: anggota.id, nama: anggota.nama, email: anggota.email, status: anggota.statusPendaftaran })
      .from(anggota)
      .where(eq(anggota.id, a.anggotaId))
      .for("update");
    if (!calon) throw new GagalKeputusan("Pendaftaran tidak ditemukan.");
    if (calon.status !== "menunggu") throw new GagalKeputusan("Pendaftaran ini sudah diputuskan sebelumnya.");

    await tx
      .update(anggota)
      .set({ statusPendaftaran: "ditolak", alasanPenolakan: alasan })
      .where(and(eq(anggota.id, calon.id), eq(anggota.statusPendaftaran, "menunggu")));
    await tx
      .update(pembayaran)
      .set({ status: "ditolak", catatan: alasan, diperiksaOleh: a.adminId, diperiksaPada: sekarang })
      .where(and(eq(pembayaran.anggotaId, calon.id), eq(pembayaran.jenis, "daftar"), eq(pembayaran.status, "menunggu")));
    await catatAudit(a.adminId, AKSI_AUDIT.pendaftaranTolak, `anggota:${calon.id}`, { alasan }, tx);
    return { anggotaId: calon.id, nama: calon.nama, email: calon.email };
  });
}

/** Kunci pembayaran perpanjangan yang masih menunggu beserta anggotanya (yang harus sudah disetujui). */
async function kunciPerpanjangan(tx: Transaksi, pembayaranId: number) {
  const [bayar] = await tx
    .select({ id: pembayaran.id, anggotaId: pembayaran.anggotaId, jenis: pembayaran.jenis, status: pembayaran.status, jumlah: pembayaran.jumlah })
    .from(pembayaran)
    .where(eq(pembayaran.id, pembayaranId))
    .for("update");
  if (!bayar) throw new GagalKeputusan("Pembayaran tidak ditemukan.");
  if (bayar.status !== "menunggu") throw new GagalKeputusan("Pembayaran ini sudah diperiksa sebelumnya.");
  if (bayar.jenis !== "perpanjang") {
    throw new GagalKeputusan("Pembayaran pendaftaran baru diputuskan bersama pendaftarannya di halaman Periksa pendaftaran.");
  }
  const [pemilik] = await tx
    .select({ id: anggota.id, status: anggota.statusPendaftaran, berlakuSampai: anggota.berlakuSampai, nama: anggota.nama, email: anggota.email })
    .from(anggota)
    .where(eq(anggota.id, bayar.anggotaId))
    .for("update");
  if (!pemilik || pemilik.status !== "disetujui") throw new GagalKeputusan("Perpanjangan hanya untuk anggota yang sudah disetujui.");
  return { bayar, pemilik };
}

export type HasilTerima = { pembayaranId: number; anggotaId: number; berlakuSampaiLama: TanggalKalender | null; berlakuSampaiBaru: TanggalKalender };

/**
 * Terima pembayaran perpanjangan: berlaku_sampai baru = hitungPerpanjangan(berlaku_sampai lama, hari ini,
 * lama_berlaku_bulan). Nomor anggota tetap. Pembayaran pendaftaran baru TIDAK diterima di sini (lihat setujuiPendaftaran).
 */
export async function terimaPembayaran(db: Db, a: { pembayaranId: number; adminId: number; sekarang?: Date }): Promise<HasilTerima> {
  const sekarang = a.sekarang ?? new Date();
  return jalankanTransaksi(db, async (tx) => {
    const { bayar, pemilik } = await kunciPerpanjangan(tx, a.pembayaranId);
    const aturan = await bacaAturanKeanggotaan(tx);
    const berlakuSampaiBaru = hitungPerpanjangan(pemilik.berlakuSampai, sekarang, aturan.lamaBerlakuBulan);
    await tx.update(anggota).set({ berlakuSampai: berlakuSampaiBaru }).where(eq(anggota.id, pemilik.id));
    await tx
      .update(pembayaran)
      .set({ status: "diterima", diperiksaOleh: a.adminId, diperiksaPada: sekarang })
      .where(and(eq(pembayaran.id, bayar.id), eq(pembayaran.status, "menunggu")));
    await catatAudit(
      a.adminId,
      AKSI_AUDIT.pembayaranTerima,
      `pembayaran:${bayar.id}`,
      { anggotaId: pemilik.id, jenis: bayar.jenis, jumlah: bayar.jumlah, berlakuSampaiLama: pemilik.berlakuSampai, berlakuSampaiBaru },
      tx,
    );
    return { pembayaranId: bayar.id, anggotaId: pemilik.id, berlakuSampaiLama: pemilik.berlakuSampai, berlakuSampaiBaru };
  });
}

/** Tolak pembayaran perpanjangan dengan alasan; masa berlaku anggota tidak berubah. */
export async function tolakPembayaran(
  db: Db,
  a: { pembayaranId: number; adminId: number; alasan: string; sekarang?: Date },
): Promise<{ pembayaranId: number; anggotaId: number }> {
  const sekarang = a.sekarang ?? new Date();
  const alasan = a.alasan.trim();
  if (!alasan) throw new GagalKeputusan("Tulis alasan penolakan pembayaran.");
  return jalankanTransaksi(db, async (tx) => {
    const { bayar, pemilik } = await kunciPerpanjangan(tx, a.pembayaranId);
    await tx
      .update(pembayaran)
      .set({ status: "ditolak", catatan: alasan, diperiksaOleh: a.adminId, diperiksaPada: sekarang })
      .where(and(eq(pembayaran.id, bayar.id), eq(pembayaran.status, "menunggu")));
    await catatAudit(a.adminId, AKSI_AUDIT.pembayaranTolak, `pembayaran:${bayar.id}`, { anggotaId: pemilik.id, jenis: bayar.jenis, alasan }, tx);
    return { pembayaranId: bayar.id, anggotaId: pemilik.id };
  });
}

/**
 * Nomor yang AKAN terbit bila pendaftaran disetujui hari ini (B2 "Nomor anggota yang akan terbit"). Hanya pratinjau:
 * counter tidak diubah, jadi persetujuan lain di antaranya bisa menggeser nomornya. Null bila kuota hari ini habis.
 */
export async function pratinjauNomorAnggota(db: Db, sekarang: Date = new Date()): Promise<string | null> {
  const hari = tanggalJakarta(sekarang);
  const [baris] = await db
    .select({ terakhir: counterNomor.terakhir })
    .from(counterNomor)
    .where(and(eq(counterNomor.jenis, "anggota"), eq(counterNomor.tanggal, hari)));
  const berikut = (baris?.terakhir ?? 0) + 1;
  return berikut > ITERASI_MAKS ? null : formatNomorAnggota(hari, berikut);
}

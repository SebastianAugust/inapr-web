// Layanan server area anggota: ringkasan halaman anggota (H2), riwayat webinar dan sertifikat, ubah profil, dan
// pengajuan perpanjangan (H4). Semua fungsi menerima `anggotaId` dari sesi (wajibAnggota) dan hanya menyentuh
// baris milik anggota itu. Menerima `db` supaya bisa diuji di database uji.
import "server-only";
import { and, desc, eq, lte, or } from "drizzle-orm";
import type { Db } from "@/db";
import { anggota, kegiatan, pembayaran, pendaftarKegiatan, sertifikat } from "@/db/schema";
import { jalankanTransaksi } from "@/db/transaksi";
import { hitungPerpanjangan, statusAnggota, type StatusAnggota } from "@/lib/domain/keanggotaan";
import type { TanggalKalender } from "@/lib/domain/tanggal";
import { bacaAturanKeanggotaan } from "@/lib/pengaturan-db";
import { keadaanPerpanjangan, sisaHari, type KeadaanPerpanjangan } from "./aturan";

export type RingkasanAkun = {
  id: number;
  nama: string;
  email: string;
  institusi: string;
  telepon: string;
  tampilDiDirektori: boolean;
  adaFoto: boolean;
  nomorAnggota: string;
  berlakuSampai: TanggalKalender;
  disetujuiPada: Date | null;
  status: StatusAnggota;
  sisaHari: number;
  perpanjangan: KeadaanPerpanjangan;
  /** Tanggal berakhir bila perpanjangan disetujui hari ini (H4 "Setelah diperpanjang"). */
  berlakuSetelahPerpanjang: TanggalKalender;
  biaya: number;
  lamaBerlakuBulan: number;
  ambangSegeraBerakhirHari: number;
  penandatangan: { nama: string; jabatan: string };
};

/** Data H2/H4 milik anggota yang masuk. Null bila anggota belum disetujui atau belum punya nomor/masa berlaku. */
export async function ringkasanAkun(db: Db, anggotaId: number, sekarang: Date = new Date()): Promise<RingkasanAkun | null> {
  const [a] = await db
    .select({
      id: anggota.id,
      nama: anggota.nama,
      email: anggota.email,
      institusi: anggota.institusi,
      telepon: anggota.telepon,
      tampilDiDirektori: anggota.tampilDiDirektori,
      fotoPath: anggota.fotoPath,
      nomorAnggota: anggota.nomorAnggota,
      berlakuSampai: anggota.berlakuSampai,
      disetujuiPada: anggota.disetujuiPada,
      status: anggota.statusPendaftaran,
    })
    .from(anggota)
    .where(eq(anggota.id, anggotaId))
    .limit(1);
  if (!a || a.status !== "disetujui" || !a.nomorAnggota || !a.berlakuSampai) return null;
  const [aturan, [menunggu]] = await Promise.all([
    bacaAturanKeanggotaan(db),
    db
      .select({ id: pembayaran.id })
      .from(pembayaran)
      .where(and(eq(pembayaran.anggotaId, anggotaId), eq(pembayaran.jenis, "perpanjang"), eq(pembayaran.status, "menunggu")))
      .limit(1),
  ]);
  const status = statusAnggota(a.berlakuSampai, sekarang, aturan.ambangSegeraBerakhirHari);
  return {
    id: a.id,
    nama: a.nama,
    email: a.email,
    institusi: a.institusi,
    telepon: a.telepon,
    tampilDiDirektori: a.tampilDiDirektori,
    adaFoto: Boolean(a.fotoPath),
    nomorAnggota: a.nomorAnggota,
    berlakuSampai: a.berlakuSampai,
    disetujuiPada: a.disetujuiPada,
    status,
    sisaHari: sisaHari(a.berlakuSampai, sekarang),
    perpanjangan: keadaanPerpanjangan(status, Boolean(menunggu)),
    berlakuSetelahPerpanjang: hitungPerpanjangan(a.berlakuSampai, sekarang, aturan.lamaBerlakuBulan),
    biaya: aturan.biaya,
    lamaBerlakuBulan: aturan.lamaBerlakuBulan,
    ambangSegeraBerakhirHari: aturan.ambangSegeraBerakhirHari,
    penandatangan: { nama: aturan.penandatangan.nama, jabatan: aturan.penandatangan.jabatan },
  };
}

export type BarisWebinar = {
  pendaftarId: number;
  judul: string;
  tanggal: Date;
  hadir: boolean;
  sertifikatAktif: boolean;
  kodeSertifikat: string | null;
};

/**
 * H2 "Webinar yang kamu hadiri": pendaftaran webinar milik anggota (dikenali dari anggota_id atau email yang sama)
 * yang kegiatannya sudah dimulai, terbaru dulu, beserta kode sertifikatnya bila sudah terbit.
 */
export async function riwayatWebinar(
  db: Db,
  a: { anggotaId: number; email: string },
  sekarang: Date = new Date(),
  batas = 50,
): Promise<BarisWebinar[]> {
  return db
    .select({
      pendaftarId: pendaftarKegiatan.id,
      judul: kegiatan.judul,
      tanggal: kegiatan.mulai,
      hadir: pendaftarKegiatan.hadir,
      sertifikatAktif: kegiatan.sertifikatAktif,
      kodeSertifikat: sertifikat.kode,
    })
    .from(pendaftarKegiatan)
    .innerJoin(kegiatan, eq(kegiatan.id, pendaftarKegiatan.kegiatanId))
    .leftJoin(sertifikat, eq(sertifikat.pendaftarKegiatanId, pendaftarKegiatan.id))
    .where(
      and(
        or(eq(pendaftarKegiatan.anggotaId, a.anggotaId), eq(pendaftarKegiatan.email, a.email.toLowerCase())),
        eq(kegiatan.jenis, "webinar"),
        lte(kegiatan.mulai, sekarang),
      ),
    )
    .orderBy(desc(kegiatan.mulai), desc(pendaftarKegiatan.id))
    .limit(batas);
}

export type IsianProfil = { nama: string; institusi: string; telepon: string; tampilDiDirektori: boolean };

/** H2 "Simpan perubahan": hanya nama, institusi, No. HP, dan tampil di direktori. Email tidak bisa diubah sendiri. */
export async function simpanProfil(db: Db, anggotaId: number, isian: IsianProfil): Promise<void> {
  await db
    .update(anggota)
    .set({ nama: isian.nama, institusi: isian.institusi, telepon: isian.telepon, tampilDiDirektori: isian.tampilDiDirektori })
    .where(and(eq(anggota.id, anggotaId), eq(anggota.statusPendaftaran, "disetujui")));
}

/** Pengajuan perpanjangan ditolak karena keadaan (pesannya aman ditampilkan ke anggota). */
export class GagalPerpanjang extends Error {}

/**
 * H4 "Kirim bukti": buat pembayaran `perpanjang` berstatus `menunggu` dengan biaya saat ini. Baris anggota dikunci
 * supaya dua kiriman bersamaan tidak membuat dua pembayaran. Hanya untuk status segera berakhir/kedaluwarsa dan
 * bila belum ada perpanjangan yang menunggu. Penerimaan oleh admin: terimaPembayaran (lib/admin/keputusan.ts).
 */
export async function ajukanPerpanjangan(
  db: Db,
  a: { anggotaId: number; buktiPath: string; sekarang?: Date },
): Promise<{ pembayaranId: number; jumlah: number }> {
  const sekarang = a.sekarang ?? new Date();
  return jalankanTransaksi(db, async (tx) => {
    const [pemilik] = await tx
      .select({ status: anggota.statusPendaftaran, berlakuSampai: anggota.berlakuSampai })
      .from(anggota)
      .where(eq(anggota.id, a.anggotaId))
      .for("update");
    if (!pemilik || pemilik.status !== "disetujui" || !pemilik.berlakuSampai) {
      throw new GagalPerpanjang("Perpanjangan hanya untuk anggota yang sudah disetujui.");
    }
    const aturan = await bacaAturanKeanggotaan(tx);
    const [menunggu] = await tx
      .select({ id: pembayaran.id })
      .from(pembayaran)
      .where(and(eq(pembayaran.anggotaId, a.anggotaId), eq(pembayaran.jenis, "perpanjang"), eq(pembayaran.status, "menunggu")))
      .limit(1);
    const keadaan = keadaanPerpanjangan(statusAnggota(pemilik.berlakuSampai, sekarang, aturan.ambangSegeraBerakhirHari), Boolean(menunggu));
    if (!keadaan.boleh) {
      throw new GagalPerpanjang(
        keadaan.alasan === "sedang-diperiksa"
          ? "Bukti perpanjanganmu sedang diperiksa pengurus. Tunggu hasilnya di email."
          : `Perpanjangan dibuka ${aturan.ambangSegeraBerakhirHari} hari sebelum masa berlaku berakhir.`,
      );
    }
    const [hasil] = await tx
      .insert(pembayaran)
      .values({ anggotaId: a.anggotaId, jenis: "perpanjang", jumlah: aturan.biaya, buktiPath: a.buktiPath, status: "menunggu", dibuatPada: sekarang })
      .$returningId();
    if (!hasil) throw new Error("Pembayaran perpanjangan gagal disimpan.");
    return { pembayaranId: hasil.id, jumlah: aturan.biaya };
  });
}

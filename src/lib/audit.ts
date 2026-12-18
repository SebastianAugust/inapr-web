// Log audit aksi admin (B10): siapa, apa, terhadap apa, kapan. Panggil di setiap aksi sensitif: masuk/keluar admin,
// atur ulang kata sandi, ubah pengaturan, setujui/tolak pendaftaran, ubah/tambah/ekspor anggota, terima/tolak/ekspor
// pembayaran, kelola kegiatan/berita/publikasi, undang/ubah pengguna. Kalimat tampilannya di
// src/lib/admin/audit-tampil.ts. Di dalam transaksi, oper `tx`
// supaya log ikut batal bila aksinya batal.
import "server-only";
import { getDb, type Db } from "@/db";
import { logAudit } from "@/db/schema";
import type { Transaksi } from "@/db/transaksi";

/** Nama aksi yang dipakai di log. Tambahkan di sini supaya konsisten (dipakai juga untuk filter B10). */
export const AKSI_AUDIT = {
  adminMasuk: "admin.masuk",
  adminMasukGagal: "admin.masuk_gagal",
  adminDikunci: "admin.dikunci",
  adminKeluar: "admin.keluar",
  adminMintaReset: "admin.minta_reset_sandi",
  adminResetSandi: "admin.reset_sandi",
  pengaturanUbah: "pengaturan.ubah",
  pendaftaranSetujui: "pendaftaran.setujui",
  pendaftaranTolak: "pendaftaran.tolak",
  anggotaTambah: "anggota.tambah",
  anggotaUbah: "anggota.ubah",
  anggotaEkspor: "anggota.ekspor",
  pembayaranTerima: "pembayaran.terima",
  pembayaranTolak: "pembayaran.tolak",
  pembayaranEkspor: "pembayaran.ekspor",
  penggunaUbah: "pengguna.ubah",
  penggunaUndang: "pengguna.undang",
  penggunaKirimUlang: "pengguna.kirim_ulang",
  penggunaNonaktif: "pengguna.nonaktif",
  penggunaAktifkan: "pengguna.aktifkan",
  kegiatanBuat: "kegiatan.buat",
  kegiatanUbah: "kegiatan.ubah",
  kegiatanTerbit: "kegiatan.terbit",
  kegiatanHapus: "kegiatan.hapus",
  beritaBuat: "berita.buat",
  beritaUbah: "berita.ubah",
  beritaTerbit: "berita.terbit",
  beritaHapus: "berita.hapus",
  publikasiBuat: "publikasi.buat",
  publikasiUbah: "publikasi.ubah",
  publikasiTerbit: "publikasi.terbit",
  publikasiHapus: "publikasi.hapus",
  kehadiranTandai: "kehadiran.tandai",
  kehadiranEkspor: "kehadiran.ekspor",
  sertifikatTerbit: "sertifikat.terbit",
  /** Klaim mandiri oleh anggota (N6); pelaku null. */
  sertifikatKlaim: "sertifikat.klaim",
  /** Putaran pengingat masa berlaku dari cron (M3); pelaku null (Sistem). Kelompok B10 "Pendaftaran". */
  pengingatKirim: "anggota.pengingat",
} as const;

export type AksiAudit = (typeof AKSI_AUDIT)[keyof typeof AKSI_AUDIT] | (string & {});

/**
 * Catat satu baris audit.
 * @param pelaku id pengguna_admin, atau null untuk aksi sistem / pelaku tak dikenal (mis. gagal masuk ke email asing).
 * @param objek mis. "anggota:12", "pengguna_admin:3", "pengaturan:biaya_keanggotaan".
 * @param detail data tambahan kecil; jangan berisi kata sandi, token, kode, atau isi berkas.
 */
export async function catatAudit(
  pelaku: number | null,
  aksi: AksiAudit,
  objek: string | null = null,
  detail: Record<string, unknown> | null = null,
  db: Db | Transaksi = getDb(),
): Promise<void> {
  await db.insert(logAudit).values({ pelakuId: pelaku, aksi: aksi.slice(0, 64), objek: objek?.slice(0, 128) ?? null, detail });
}

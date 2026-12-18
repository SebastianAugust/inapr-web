// Kunci pengaturan yang diubah admin di halaman Pengaturan (B4) beserta nilai awalnya.
// Nilai disimpan sebagai teks di tabel `pengaturan`; pembacaan bertipe ditambahkan bersama halaman Pengaturan.
import { BATAS_UNGGAH_BYTE } from "./unggah";

export const PENGATURAN_AWAL = {
  /** Rupiah per tahun (DESIGN-SPEC bagian 3). */
  biaya_keanggotaan: "100000",
  lama_berlaku_bulan: "12",
  ambang_segera_berakhir_hari: "30",
  /** Batas unggah yang dipakai aplikasi; tidak boleh melebihi BATAS_UNGGAH_BYTE (batas keras server). */
  batas_upload_mb: String(BATAS_UNGGAH_BYTE / 1024 / 1024),
  /** Rekening tujuan transfer; kosong sampai diisi admin (B4 menampilkan placeholder). */
  rekening_bank: "",
  rekening_nomor: "",
  rekening_pemilik: "",
  /** Penandatangan kartu, surat sambutan, dan sertifikat (B4). */
  penandatangan_nama: "[Nama Ketua]",
  penandatangan_jabatan: "President INAPR",
  /** Path privat PNG tanda tangan (UPLOAD_DIR/ttd/...), kosong sampai diunggah di B4. */
  penandatangan_ttd: "",
} as const satisfies Record<string, string>;

export type KunciPengaturan = keyof typeof PENGATURAN_AWAL;

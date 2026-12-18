// Teks tetap halaman publik, disalin dari board P3, G1, G7, G8. Teks dalam kurung siku adalah placeholder
// konten dari desain: biarkan apa adanya sampai pengurus memberi teks final (jangan dikarang).
import { BATAS_UNGGAH_BYTE, formatUkuran, labelJenis } from "@/lib/unggah";

/** P3 · Tentang INAPR. */
export const TENTANG_RINGKAS =
  "INAPR adalah organisasi nasional bagi peminat kecerdasan buatan yang berfokus pada pengenalan pola. Sejak 2018 kami menjadi anggota International Association for Pattern Recognition (IAPR), jadi peneliti dan praktisi Indonesia bisa ikut jaringan IAPR lewat INAPR.";

/** P3 · 01 Bidang kajian. */
export const BIDANG_KAJIAN: Array<{ judul: string; keterangan: string }> = [
  { judul: "Visi komputer", keterangan: "Mesin membaca gambar dan video: deteksi objek, segmentasi, pelacakan." },
  { judul: "Pembelajaran mesin", keterangan: "Model yang belajar dari data, dari klasifikasi sederhana sampai jaringan saraf dalam." },
  { judul: "Biometrik", keterangan: "Mengenali orang lewat wajah, sidik jari, iris, atau suara." },
  { judul: "Ucapan dan tulisan", keterangan: "Dari suara dan aksara menjadi teks, termasuk bahasa dan aksara daerah." },
  { judul: "Citra medis", keterangan: "Membantu membaca hasil rontgen, CT, dan patologi." },
  { judul: "Sinyal dan sensor", keterangan: "Pola dari data deret waktu, perangkat IoT, dan sinyal biologis." },
];

/** G1 · Area riset yang kami kenal (urutan juga dipakai filter direktori). */
export const AREA_RISET = [
  "Visi komputer",
  "Pembelajaran mesin",
  "Pengolahan citra",
  "Pengenalan ucapan",
  "Pengolahan bahasa alami",
  "Biometrik",
  "Citra medis",
  "Robotika",
] as const;

/** P3 · 04 Keanggotaan, langkah di sisi kanan. `batasByte` = batas unggah efektif dari server. */
export const langkahDaftar = (batasByte: number = BATAS_UNGGAH_BYTE): Array<{ judul: string; keterangan: string }> => [
  { judul: "Isi formulir", keterangan: "Data diri, area riset, dan profil singkat." },
  {
    judul: "Unggah bukti pembayaran",
    keterangan: `${labelJenis("image/jpeg,image/png,application/pdf")}, maksimal ${formatUkuran(batasByte)}.`,
  },
  { judul: "Pengurus memeriksa", keterangan: "Biasanya dalam [N] hari kerja." },
  { judul: "Nomor anggota dan kartu terbit", keterangan: "Contoh: 20261210001, dari tanggal daftar dan urutan." },
];

/** G1 · Profil. */
export const PROFIL = {
  judul: "Wadah peneliti dan praktisi pengenalan pola di Indonesia",
  isi: "INAPR menghimpun dosen, peneliti, mahasiswa, dan praktisi yang menekuni kecerdasan buatan, dengan fokus pada pengenalan pola. IAPR adalah federasi organisasi nasional, satu per negara. INAPR disetujui sebagai anggota IAPR pada 22 Agustus 2018 dan menjadi jalur komunitas Indonesia ke jaringan itu.",
  tahunIapr: "2018",
};

/** G1 · Visi dan misi (teks resmi menunggu pengurus). */
export const VISI = "[Visi INAPR. Teks resmi dari pengurus.]";
export const MISI = ["[Misi pertama]", "[Misi kedua]", "[Misi ketiga]"];

/** G1 · Struktur pengurus. Baris kedua desain berisi dua orang di kolom 1 dan 3. */
export const PENGURUS: Array<Array<{ nama: string; jabatan: string }>> = [
  [
    { nama: "[Nama Ketua]", jabatan: "President" },
    { nama: "[Nama]", jabatan: "Wakil ketua" },
    { nama: "[Nama]", jabatan: "Sekretaris" },
    { nama: "[Nama]", jabatan: "Bendahara" },
  ],
  [
    { nama: "[Nama]", jabatan: "Bidang kegiatan" },
    { nama: "[Nama]", jabatan: "Bidang publikasi" },
  ],
];

/**
 * G1 · Dokumen unduhan. `berkas` berisi URL atau path publik (mis. "publik/dokumen/anggaran-dasar.pdf" di
 * folder unggahan); selama masih placeholder, tautan "PDF" tampil tanpa bisa diklik.
 */
export const DOKUMEN: Array<{ judul: string; berkas: string }> = [
  { judul: "Anggaran dasar", berkas: "[Berkas PDF]" },
  { judul: "Anggaran rumah tangga", berkas: "[Berkas PDF]" },
  { judul: "Surat pengesahan IAPR", berkas: "[Berkas PDF]" },
];

/** G8 · Privasi dan ketentuan. `{biaya}` dan `{bulan}` diisi dari Pengaturan. */
export const PRIVASI = {
  diperbarui: "[TGL] [BULAN] [TAHUN]",
  bagian: [
    {
      id: "data",
      judul: "Data yang kami kumpulkan",
      isi: "Email, nama, institusi, nomor HP, foto, area riset, profil singkat, dan bukti pembayaran.",
    },
    {
      id: "penggunaan",
      judul: "Untuk apa data dipakai",
      isi: "Memeriksa pendaftaran, menerbitkan kartu dan sertifikat, serta menghubungimu soal kegiatan.",
    },
    {
      id: "direktori",
      judul: "Direktori publik",
      isi: "Nama dan institusimu tampil di direktori hanya jika kamu menyetujuinya saat mendaftar. Persetujuan itu bisa kamu cabut.",
    },
    { id: "penyimpanan", judul: "Penyimpanan", isi: "[Lama penyimpanan dan lokasi data. Teks final dari pengurus.]" },
    { id: "hak", judul: "Hakmu", isi: "Meminta salinan, memperbaiki, atau menghapus datamu lewat [kontak]." },
    {
      id: "ketentuan",
      judul: "Biaya dan ketentuan",
      isi: "Biaya keanggotaan {biaya} per tahun dan berlaku {bulan} bulan sejak pendaftaran disetujui. [Ketentuan pengembalian dan perpanjangan.]",
    },
  ],
} as const;

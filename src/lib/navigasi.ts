// Isi navigasi dan footer dari board P3/G10/K1. Teks bertanda [..] adalah placeholder konten (jangan dikarang).

export type Tautan = { label: string; href: string };

export const NAV_PUBLIK: Tautan[] = [
  { label: "Tentang", href: "/tentang" },
  { label: "Kegiatan", href: "/kegiatan" },
  { label: "Anggota", href: "/anggota" },
  { label: "Berita", href: "/berita" },
  { label: "Publikasi", href: "/publikasi" },
  { label: "Kontak", href: "/kontak" },
];

export const CTA_DAFTAR: Tautan = { label: "Daftar anggota", href: "/daftar" };
export const CTA_MASUK: Tautan = { label: "Masuk anggota", href: "/masuk" };

export const KONTAK = {
  email: "[EMAIL RESMI]",
  telepon: "[TELEPON]",
  alamat: "[ALAMAT SEKRETARIAT]",
  /** G7 */
  jamLayanan: "[Hari dan jam]",
  /** G7. Isi dengan URL grup bila sudah ada; selama placeholder tampil sebagai teks. */
  grupTelegram: "[Tautan grup]",
};

export const DESKRIPSI_ORGANISASI =
  "Indonesian Association for Pattern Recognition, anggota International Association for Pattern Recognition (IAPR).";

export const HAK_CIPTA = "© [TAHUN] INAPR";

export const FOOTER_KOLOM: Array<{ judul: string; tautan: Tautan[] }> = [
  {
    judul: "Tentang",
    tautan: [
      { label: "Profil dan sejarah", href: "/tentang#sejarah" },
      { label: "Visi dan misi", href: "/tentang#visi-misi" },
      { label: "Struktur pengurus", href: "/tentang#pengurus" },
      { label: "Anggaran dasar", href: "/tentang#anggaran-dasar" },
    ],
  },
  {
    judul: "Keanggotaan",
    tautan: [
      { label: "Daftar anggota", href: "/daftar" },
      { label: "Direktori", href: "/anggota" },
      { label: "Biaya dan ketentuan", href: "/privasi#ketentuan" },
      { label: "Kebijakan privasi", href: "/privasi" },
    ],
  },
];

export type AdminNavId =
  | "ringkasan"
  | "pendaftaran"
  | "anggota"
  | "kegiatan"
  | "sertifikat"
  | "berita"
  | "publikasi"
  | "invoice"
  | "audit-log"
  | "pengguna"
  | "pengaturan";

export type PeranAdmin = "superadmin" | "admin";

export const NAV_ADMIN: Array<Tautan & { id: AdminNavId; hanyaSuperadmin?: boolean }> = [
  { id: "ringkasan", label: "Ringkasan", href: "/admin" },
  { id: "pendaftaran", label: "Pendaftaran", href: "/admin/pendaftaran" },
  { id: "anggota", label: "Anggota", href: "/admin/anggota" },
  { id: "kegiatan", label: "Kegiatan", href: "/admin/kegiatan" },
  { id: "sertifikat", label: "Sertifikat", href: "/admin/kehadiran" },
  { id: "berita", label: "Berita", href: "/admin/berita" },
  { id: "publikasi", label: "Publikasi", href: "/admin/publikasi" },
  { id: "invoice", label: "Invoice", href: "/admin/invoice" },
  { id: "audit-log", label: "Audit log", href: "/admin/audit-log" },
  { id: "pengguna", label: "Pengguna", href: "/admin/pengguna", hanyaSuperadmin: true },
  { id: "pengaturan", label: "Pengaturan", href: "/admin/pengaturan", hanyaSuperadmin: true },
];

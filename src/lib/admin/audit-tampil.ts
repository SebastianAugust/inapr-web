// Tampilan log audit (B10): kelompok filter, kalimat tindakan Bahasa Indonesia dari kode aksi + detail, dan warna
// garis baris. Murni (tanpa DB), supaya kalimatnya bisa diuji.
import { nilaiPengaturanTampil, NAMA_PENGATURAN } from "./pengaturan-aturan";
import type { KunciPengaturan } from "@/lib/pengaturan";

/** Pil filter B10. "Masuk" = masuk/keluar dan kata sandi admin. */
export const KELOMPOK_AUDIT = ["semua", "pendaftaran", "sertifikat", "pengaturan", "pengguna", "masuk"] as const;
export type KelompokAudit = (typeof KELOMPOK_AUDIT)[number];

export const LABEL_KELOMPOK_AUDIT: Record<KelompokAudit, string> = {
  semua: "Semua",
  pendaftaran: "Pendaftaran",
  sertifikat: "Sertifikat",
  pengaturan: "Pengaturan",
  pengguna: "Pengguna",
  masuk: "Masuk",
};

/** Awalan kode aksi per kelompok (SQL: aksi LIKE 'awalan%'). */
export const AWALAN_KELOMPOK: Record<Exclude<KelompokAudit, "semua">, string[]> = {
  pendaftaran: ["pendaftaran.", "anggota.", "pembayaran."],
  sertifikat: ["sertifikat.", "kehadiran."],
  pengaturan: ["pengaturan."],
  pengguna: ["pengguna."],
  masuk: ["admin."],
};

/** Kalimat dasar setiap aksi (tanpa detail). Dipakai juga untuk pencarian "Cari tindakan". */
export const KALIMAT_AKSI: Record<string, string> = {
  "admin.masuk": "Masuk ke admin",
  "admin.masuk_gagal": "Gagal masuk ke admin",
  "admin.dikunci": "Akun dikunci sementara setelah gagal masuk berulang",
  "admin.keluar": "Keluar dari admin",
  "admin.minta_reset_sandi": "Meminta tautan atur ulang kata sandi",
  "admin.reset_sandi": "Mengatur kata sandi baru",
  "pengaturan.ubah": "Mengubah pengaturan",
  "pendaftaran.setujui": "Menyetujui pendaftaran dan menerbitkan nomor anggota",
  "pendaftaran.tolak": "Menolak pendaftaran",
  "anggota.tambah": "Menambahkan anggota manual",
  "anggota.ubah": "Mengubah data anggota",
  "anggota.ekspor": "Mengekspor data anggota ke CSV",
  "pembayaran.terima": "Menerima pembayaran perpanjangan",
  "pembayaran.tolak": "Menolak pembayaran",
  "pembayaran.ekspor": "Mengekspor data pembayaran ke CSV",
  "kegiatan.buat": "Membuat kegiatan",
  "kegiatan.ubah": "Mengubah kegiatan",
  "kegiatan.terbit": "Menerbitkan kegiatan",
  "kegiatan.hapus": "Menghapus kegiatan",
  "berita.buat": "Menulis berita",
  "berita.ubah": "Mengubah berita",
  "berita.terbit": "Menerbitkan berita",
  "berita.hapus": "Menghapus berita",
  "publikasi.buat": "Menambah publikasi",
  "publikasi.ubah": "Mengubah publikasi",
  "publikasi.terbit": "Menerbitkan publikasi",
  "publikasi.hapus": "Menghapus publikasi",
  "pengguna.undang": "Mengundang pengurus baru",
  "pengguna.kirim_ulang": "Mengirim ulang undangan pengurus",
  "pengguna.ubah": "Mengubah peran pengurus",
  "pengguna.nonaktif": "Menonaktifkan pengurus",
  "pengguna.aktifkan": "Mengaktifkan kembali pengurus",
  "kehadiran.tandai": "Mengubah kehadiran peserta",
  "kehadiran.ekspor": "Mengekspor daftar peserta ke CSV",
  "sertifikat.terbit": "Menerbitkan sertifikat untuk anggota yang hadir",
  "sertifikat.klaim": "Sertifikat diklaim anggota",
  "anggota.pengingat": "Mengirim pengingat masa berlaku",
};

const LABEL_PERAN: Record<string, string> = { superadmin: "Superadmin", admin: "Pengurus" };

function teks(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

/** Kalimat tindakan B10, mis. "Mengubah biaya keanggotaan dari Rp100.000 ke Rp150.000". */
export function kalimatAudit(aksi: string, detail: Record<string, unknown> | null): string {
  const d = detail ?? {};
  switch (aksi) {
    case "pengaturan.ubah": {
      const kunci = teks(d.kunci);
      if (!kunci || !Object.hasOwn(NAMA_PENGATURAN, kunci)) break;
      const nama = NAMA_PENGATURAN[kunci as KunciPengaturan];
      if (kunci === "penandatangan_ttd") return `Mengganti ${nama}`;
      return `Mengubah ${nama} dari ${nilaiPengaturanTampil(kunci, d.dari)} ke ${nilaiPengaturanTampil(kunci, d.ke)}`;
    }
    case "pendaftaran.tolak":
    case "pembayaran.tolak": {
      const alasan = teks(d.alasan);
      if (alasan) return `${KALIMAT_AKSI[aksi]}, alasan: ${alasan}`;
      break;
    }
    case "anggota.ekspor":
    case "pembayaran.ekspor":
    case "kehadiran.ekspor":
      if (typeof d.jumlah === "number") return `${KALIMAT_AKSI[aksi]} (${d.jumlah.toLocaleString("id-ID")} baris)`;
      break;
    case "anggota.pengingat":
      if (typeof d.dikirim === "number") {
        const gagal = typeof d.gagal === "number" && d.gagal > 0 ? `, ${d.gagal.toLocaleString("id-ID")} gagal` : "";
        return `Mengirim ${d.dikirim.toLocaleString("id-ID")} pengingat masa berlaku${gagal}`;
      }
      break;
    case "kehadiran.tandai":
      if (typeof d.jumlah === "number") {
        return `Menandai ${d.jumlah.toLocaleString("id-ID")} peserta ${d.hadir === false ? "tidak hadir" : "hadir"}`;
      }
      break;
    case "sertifikat.terbit":
      if (typeof d.jumlah === "number") return `Menerbitkan ${d.jumlah.toLocaleString("id-ID")} sertifikat untuk anggota yang hadir`;
      break;
    case "pengguna.ubah": {
      const dari = teks(d.peranDari);
      const ke = teks(d.peranKe);
      if (dari && ke) return `Mengubah peran dari ${LABEL_PERAN[dari] ?? dari} ke ${LABEL_PERAN[ke] ?? ke}`;
      break;
    }
  }
  return KALIMAT_AKSI[aksi] ?? aksi;
}

export type AksenAudit = "sukses" | "bahaya" | "crimson" | "peringatan" | "netral";

/** Warna garis kiri baris B10: hijau (setuju/terbit), crimson (pengaturan), merah (tolak/hapus), abu (masuk), kuning (undang). */
export function aksenAudit(aksi: string): AksenAudit {
  if (/\.(tolak|hapus|nonaktif|masuk_gagal|dikunci)$/.test(aksi)) return "bahaya";
  if (aksi.startsWith("pengaturan.")) return "crimson";
  if (aksi.startsWith("admin.")) return "netral";
  if (/\.(undang|kirim_ulang)$/.test(aksi)) return "peringatan";
  return "sukses";
}

/** Kode aksi yang kalimat dasarnya memuat kata kunci (pencarian "Cari tindakan atau nama"). */
export function aksiCocok(q: string): string[] {
  const k = q.trim().toLowerCase();
  if (!k) return [];
  return Object.entries(KALIMAT_AKSI)
    .filter(([kode, kalimat]) => kalimat.toLowerCase().includes(k) || kode.includes(k))
    .map(([kode]) => kode);
}

// ---------------------------------------------------------------------------------------------------------------
// Parameter URL B10
// ---------------------------------------------------------------------------------------------------------------

export type KueriAudit = {
  q?: string;
  kelompok: KelompokAudit;
  /** id pengguna_admin, atau "sistem" (pelaku kosong). */
  pelaku?: number | "sistem";
  /** Tanggal kalender WIB "YYYY-MM-DD", inklusif. */
  dari?: string;
  sampai?: string;
};

const POLA_TGL = /^\d{4}-\d{2}-\d{2}$/;

export function bacaKueriAudit(sp: Record<string, string | string[] | undefined>): KueriAudit {
  const satu = (k: string) => {
    const v = sp[k];
    return Array.isArray(v) ? v[0] : v;
  };
  const q = satu("q")?.trim().slice(0, 100) || undefined;
  const kel = satu("kelompok");
  const kelompok = kel && (KELOMPOK_AUDIT as readonly string[]).includes(kel) ? (kel as KelompokAudit) : "semua";
  const p = satu("pelaku");
  const pelaku = p === "sistem" ? "sistem" : p && /^[1-9]\d{0,9}$/.test(p) ? Number(p) : undefined;
  const tgl = (k: string) => {
    const v = satu(k);
    return v && POLA_TGL.test(v) ? v : undefined;
  };
  let dari = tgl("dari");
  let sampai = tgl("sampai");
  if (dari && sampai && dari > sampai) [dari, sampai] = [sampai, dari];
  return { q, kelompok, pelaku, dari, sampai };
}

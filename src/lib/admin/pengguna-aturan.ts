// Aturan murni halaman Pengguna (B11): label peran, status baris, waktu masuk terakhir, dan syarat perubahan
// peran/keaktifan. Pemeriksaan yang sama dijalankan lagi di server di dalam transaksi (src/lib/admin/pengguna.ts).
import { z } from "zod";
import { PERAN_ADMIN } from "@/db/schema";
import type { NadaPil } from "@/components/ui/pil";
import type { PeranAdmin } from "@/lib/auth/aturan";
import { skemaEmailMasuk } from "@/lib/auth/aturan";
import { bagianTanggal } from "@/lib/publik/format";
import { tanggalJakarta } from "@/lib/domain/tanggal";

/** Board B11 memakai "Pengurus" untuk admin biasa. */
export const LABEL_PERAN: Record<PeranAdmin, string> = { superadmin: "Superadmin", admin: "Pengurus" };

export type StatusPengguna = "superadmin" | "pengurus" | "diundang" | "nonaktif";

/** Diundang = belum pernah masuk (kata sandi belum diatur lewat tautan undangan). */
export function statusPengguna(p: { peran: PeranAdmin; aktif: boolean; terakhirMasuk: Date | null }): StatusPengguna {
  if (!p.aktif) return "nonaktif";
  if (!p.terakhirMasuk) return "diundang";
  return p.peran === "superadmin" ? "superadmin" : "pengurus";
}

export const STATUS_PENGGUNA_TAMPIL: Record<StatusPengguna, { label: string; nada: NadaPil }> = {
  superadmin: { label: "Superadmin", nada: "peringatan" },
  pengurus: { label: "Pengurus", nada: "sukses" },
  diundang: { label: "Diundang", nada: "abu" },
  nonaktif: { label: "Nonaktif", nada: "bahaya" },
};

/** "hari ini 10.40", "11 Des 09.02", atau "belum masuk" (B11). */
export function teksTerakhirMasuk(waktu: Date | null, sekarang: Date): string {
  if (!waktu) return "belum masuk";
  const b = bagianTanggal(waktu);
  if (tanggalJakarta(waktu) === tanggalJakarta(sekarang)) return `hari ini ${b.jam}`;
  const tahunIni = tanggalJakarta(waktu).slice(0, 4) === tanggalJakarta(sekarang).slice(0, 4);
  return `${b.tgl} ${b.bulanPendek}${tahunIni ? "" : ` ${b.tahun}`} ${b.jam}`;
}

export const PESAN_DIRI_SENDIRI = "Kamu tidak bisa menurunkan peran atau menonaktifkan akunmu sendiri.";
export const PESAN_SUPERADMIN_TERAKHIR = "Harus selalu ada minimal satu superadmin aktif.";

/**
 * Syarat perubahan peran/keaktifan. `superadminAktifLain` = jumlah superadmin aktif SELAIN target (dihitung di
 * dalam transaksi dengan baris terkunci). Null bila boleh.
 */
export function periksaUbahPengguna(a: {
  pelakuId: number;
  target: { id: number; peran: PeranAdmin; aktif: boolean };
  baru: { peran: PeranAdmin; aktif: boolean };
  superadminAktifLain: number;
}): string | null {
  const turun = a.target.peran === "superadmin" && a.baru.peran !== "superadmin";
  const mati = a.target.aktif && !a.baru.aktif;
  if (a.pelakuId === a.target.id && (turun || mati)) return PESAN_DIRI_SENDIRI;
  const superadminHilang = a.target.peran === "superadmin" && a.target.aktif && (turun || mati);
  if (superadminHilang && a.superadminAktifLain < 1) return PESAN_SUPERADMIN_TERAKHIR;
  return null;
}

export const skemaUndang = z.object({
  nama: z.string().trim().min(2, "Nama wajib diisi.").max(150, "Nama maksimal 150 karakter."),
  email: skemaEmailMasuk,
  peran: z.enum(PERAN_ADMIN, { error: "Pilih peran." }),
});

export const skemaUbahPengguna = z.object({
  peran: z.enum(PERAN_ADMIN, { error: "Pilih peran." }),
  aktif: z.boolean(),
});

/** Tautan undangan berlaku 3 hari (lebih lama dari tautan atur ulang 30 menit, karena undangan bisa dibuka nanti). */
export const UNDANGAN_BERLAKU_JAM = 72;

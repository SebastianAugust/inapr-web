// Aturan autentikasi yang murni (tanpa DB, tanpa Next), supaya bisa diuji langsung. Angka di sini adalah satu-satunya
// sumber untuk batas waktu dan batas percobaan; teks antarmuka mengambil angkanya dari sini juga.
import { z } from "zod";
import type { PERAN_ADMIN } from "@/db/schema";

/** Kode masuk anggota (H1): berlaku 10 menit, hangus setelah 5 tebakan salah. */
export const KODE_BERLAKU_MENIT = 10;
export const KODE_MAKS_SALAH = 5;

/** Masuk admin (A1): setelah 5 kali salah, email dikunci 15 menit. */
export const ADMIN_MAKS_GAGAL = 5;
export const ADMIN_KUNCI_MENIT = 15;

/** Tautan atur ulang kata sandi admin (A5). */
export const RESET_BERLAKU_MENIT = 30;

/** Umur sesi. Sesi admin sengaja pendek; anggota jarang masuk sehingga dibuat lebih panjang. */
export const SESI_ADMIN_JAM = 12;
export const SESI_ANGGOTA_HARI = 30;

/** Kata sandi admin: minimal 10 karakter (A5), maksimal 72 byte (batas bcrypt; sisanya diabaikan diam-diam). */
export const SANDI_MIN = 10;
export const SANDI_MAKS_BYTE = 72;

export type PeranAdmin = (typeof PERAN_ADMIN)[number];
export type KebutuhanPeran = "admin" | "superadmin";

const TINGKAT: Record<PeranAdmin, number> = { admin: 1, superadmin: 2 };

/** Apakah peran memenuhi kebutuhan. Superadmin boleh semua yang boleh admin; admin biasa tidak boleh bagian superadmin. */
export function peranMemenuhi(peran: PeranAdmin | null | undefined, kebutuhan: KebutuhanPeran): boolean {
  if (!peran || !Object.hasOwn(TINGKAT, peran)) return false;
  return TINGKAT[peran] >= TINGKAT[kebutuhan];
}

export const skemaEmailMasuk = z
  .string({ error: "Email wajib diisi." })
  .trim()
  .toLowerCase()
  .min(1, "Email wajib diisi.")
  .max(254, "Email terlalu panjang.")
  .pipe(z.email("Format email belum benar. Contoh: nama@institusi.ac.id"));

export const skemaKode = z
  .string({ error: "Ketik 6 digit kode dari email." })
  .transform((v) => v.replace(/\s+/g, ""))
  .pipe(z.string().regex(/^\d{6}$/, "Ketik 6 digit kode dari email."));

/** Kata sandi baru (A5). Panjang dihitung dalam byte UTF-8 karena bcrypt membatasi 72 byte. */
export const skemaSandiBaru = z
  .object({
    sandi: z
      .string()
      .min(SANDI_MIN, `Kata sandi minimal ${SANDI_MIN} karakter.`)
      .refine((v) => new TextEncoder().encode(v).length <= SANDI_MAKS_BYTE, `Kata sandi terlalu panjang (maksimal ${SANDI_MAKS_BYTE} byte).`),
    ulangi: z.string(),
  })
  .refine((v) => v.sandi === v.ulangi, { path: ["ulangi"], message: "Kedua kata sandi belum sama." });

export type KeadaanKode = {
  dipakai: boolean;
  kedaluwarsa: Date;
  percobaan: number;
  /** False untuk baris tantangan email yang tidak terdaftar: tidak pernah bisa berhasil. */
  untukAnggota: boolean;
};

export type HasilKode =
  | { hasil: "berhasil" }
  /** Tebakan salah; `sisa` = sisa percobaan SETELAH tebakan ini (0 berarti kode kini hangus). */
  | { hasil: "salah"; sisa: number }
  | { hasil: "hangus" }
  | { hasil: "tidak_berlaku" };

/**
 * Nilai satu tebakan kode. Urutan pemeriksaan: ada dan belum dipakai, belum kedaluwarsa, belum hangus, lalu cocok.
 * Pemanggil wajib mencatat tebakan salah (percobaan + 1) dan menandai kode terpakai bila berhasil, secara atomik.
 */
export function nilaiKode(keadaan: KeadaanKode | null, cocok: boolean, sekarang: Date): HasilKode {
  if (!keadaan || keadaan.dipakai || keadaan.kedaluwarsa.getTime() <= sekarang.getTime()) return { hasil: "tidak_berlaku" };
  if (keadaan.percobaan >= KODE_MAKS_SALAH) return { hasil: "hangus" };
  if (cocok && keadaan.untukAnggota) return { hasil: "berhasil" };
  return { hasil: "salah", sisa: Math.max(0, KODE_MAKS_SALAH - keadaan.percobaan - 1) };
}

/** Tautan masuk berlaku bila kodenya masih berlaku (tautan dan kode berbagi satu baris dan satu status). */
export function tautanBerlaku(keadaan: KeadaanKode | null, sekarang: Date): boolean {
  return nilaiKode(keadaan, true, sekarang).hasil === "berhasil";
}

/** Pesan untuk hasil kode yang tidak berhasil (H1). */
export function pesanKode(h: Exclude<HasilKode, { hasil: "berhasil" }>): string {
  switch (h.hasil) {
    case "salah":
      return h.sisa > 0 ? `Kode salah. Sisa percobaan: ${h.sisa}.` : "Kode salah dan sekarang sudah hangus. Kirim kode baru.";
    case "hangus":
      return "Kode ini sudah hangus karena terlalu banyak percobaan. Kirim kode baru.";
    case "tidak_berlaku":
      return "Kode sudah kedaluwarsa atau sudah dipakai. Kirim kode baru.";
  }
}

/** Keadaan kunci admin setelah satu kegagalan lagi. Kegagalan ke-5 mengunci dan menghitung ulang dari nol. */
export function setelahGagal(gagalSebelumnya: number, sekarang: Date): { gagal: number; terkunciSampai: Date | null } {
  const gagal = gagalSebelumnya + 1;
  if (gagal >= ADMIN_MAKS_GAGAL) return { gagal: 0, terkunciSampai: new Date(sekarang.getTime() + ADMIN_KUNCI_MENIT * 60_000) };
  return { gagal, terkunciSampai: null };
}

/** Sisa menit kunci (dibulatkan ke atas), atau 0 bila tidak terkunci. */
export function sisaMenitKunci(terkunciSampai: Date | null, sekarang: Date): number {
  if (!terkunciSampai) return 0;
  const ms = terkunciSampai.getTime() - sekarang.getTime();
  return ms > 0 ? Math.ceil(ms / 60_000) : 0;
}

/** Penundaan jawaban setelah kata sandi salah: 250 ms, 500 ms, 1 s, 2 s, lalu maksimal 4 s. */
export function penundaanGagal(gagal: number): number {
  if (gagal <= 0) return 0;
  return Math.min(250 * 2 ** (gagal - 1), 4000);
}

/**
 * Tujuan setelah masuk dari parameter `ke`. Hanya path internal di bawah `awalan` yang diterima (bukan "//host",
 * bukan URL absolut, bukan backslash), supaya tidak bisa dipakai untuk pengalihan terbuka.
 */
export function tujuanAman(ke: unknown, awalan: string, bawaan: string): string {
  if (typeof ke !== "string" || ke.length > 512) return bawaan;
  if (!ke.startsWith("/") || ke.startsWith("//") || ke.includes("\\") || /[\u0000-\u001f]/.test(ke)) return bawaan;
  if (ke !== awalan && !ke.startsWith(awalan.endsWith("/") ? awalan : `${awalan}/`) && !ke.startsWith(`${awalan}?`)) return bawaan;
  return ke;
}

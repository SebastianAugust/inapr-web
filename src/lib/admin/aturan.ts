// Bagian murni panel admin (B1, B2, B5, B9): parameter daftar, label status, nomor invoice, CSV. Diuji di aturan.test.ts.
import { tambahHari, tanggalJakarta, type TanggalKalender } from "@/lib/domain/tanggal";
import type { StatusAnggota } from "@/lib/domain/keanggotaan";
import { pilihan, satu, teksCari, type SearchParams } from "@/lib/publik/parameter";

/** Baris per halaman semua daftar admin (B5 dan B9 menampilkan sekitar delapan sampai sepuluh baris). */
export const UKURAN_HALAMAN_ADMIN = 10;

// ---------------------------------------------------------------------------------------------------------------
// Label dan nada status
// ---------------------------------------------------------------------------------------------------------------

export type Nada = "peringatan" | "sukses" | "bahaya";

export const STATUS_PENDAFTARAN_TAMPIL = {
  menunggu: { label: "Menunggu", nada: "peringatan" },
  disetujui: { label: "Disetujui", nada: "sukses" },
  ditolak: { label: "Ditolak", nada: "bahaya" },
} as const satisfies Record<string, { label: string; nada: Nada }>;

/** B9: pembayaran diterima tampil sebagai "Lunas". */
export const STATUS_PEMBAYARAN_TAMPIL = {
  menunggu: { label: "Menunggu", nada: "peringatan" },
  diterima: { label: "Lunas", nada: "sukses" },
  ditolak: { label: "Ditolak", nada: "bahaya" },
} as const satisfies Record<string, { label: string; nada: Nada }>;

export const STATUS_ANGGOTA_TAMPIL = {
  aktif: { label: "Aktif", nada: "sukses" },
  segera_berakhir: { label: "Segera berakhir", nada: "peringatan" },
  kedaluwarsa: { label: "Kedaluwarsa", nada: "bahaya" },
} as const satisfies Record<StatusAnggota, { label: string; nada: Nada }>;

export const JENIS_PEMBAYARAN_TAMPIL = { daftar: "Pendaftaran baru", perpanjang: "Perpanjangan" } as const;

/** "INV-0001". Nomor diturunkan dari id pembayaran (urut dan unik), tidak disimpan terpisah. */
export function nomorInvoice(id: number): string {
  return `INV-${String(id).padStart(4, "0")}`;
}

// ---------------------------------------------------------------------------------------------------------------
// Parameter daftar (searchParams tidak dipercaya)
// ---------------------------------------------------------------------------------------------------------------

export const FILTER_PENDAFTARAN = ["menunggu", "disetujui", "ditolak", "semua"] as const;
export type FilterPendaftaran = (typeof FILTER_PENDAFTARAN)[number];

export const FILTER_ANGGOTA = ["semua", "aktif", "segera_berakhir", "kedaluwarsa"] as const;
export type FilterAnggota = (typeof FILTER_ANGGOTA)[number];

export const URUT_ANGGOTA = ["nomor", "nama", "institusi", "berlaku"] as const;
export type UrutAnggota = (typeof URUT_ANGGOTA)[number];
export const ARAH = ["naik", "turun"] as const;
export type Arah = (typeof ARAH)[number];

/** Arah bawaan saat kolom pertama kali diklik: teks naik (A-Z), nomor dan tanggal terbaru dulu. */
export const ARAH_AWAL: Record<UrutAnggota, Arah> = { nomor: "turun", nama: "naik", institusi: "naik", berlaku: "naik" };

/** B9: satu baris filter berisi jenis dan status sekaligus. */
export const FILTER_INVOICE = ["semua", "daftar", "perpanjang", "menunggu", "ditolak"] as const;
export type FilterInvoice = (typeof FILTER_INVOICE)[number];

/** Parameter daftar anggota dari URL (B5 dan rute ekspor CSV). `urutUrl` kosong bila urutan bawaan. */
export function bacaKueriAnggota(sp: SearchParams) {
  const q = teksCari(satu(sp, "q"));
  const filter: FilterAnggota = pilihan(satu(sp, "status"), FILTER_ANGGOTA) ?? "semua";
  const urutUrl = pilihan(satu(sp, "urut"), URUT_ANGGOTA);
  const urut: UrutAnggota = urutUrl ?? "nomor";
  const arah: Arah = pilihan(satu(sp, "arah"), ARAH) ?? ARAH_AWAL[urut];
  return { q, filter, urut, arah, urutUrl };
}

export const ID_MAKS = 2_147_483_647;

/** Id baris dari segmen URL; null bila bukan bilangan bulat positif (mencegah "1e3", "01", "-1"). */
export function idDariParam(nilai: string): number | null {
  if (!/^[1-9]\d{0,9}$/.test(nilai)) return null;
  const n = Number(nilai);
  return n <= ID_MAKS ? n : null;
}

// ---------------------------------------------------------------------------------------------------------------
// Tanggal
// ---------------------------------------------------------------------------------------------------------------

/**
 * Batas tanggal kalender untuk status anggota pada `sekarang` (Asia/Jakarta), sama dengan `statusAnggota`:
 * kedaluwarsa bila berlaku_sampai < hariIni; segera berakhir bila hariIni <= berlaku_sampai <= batasSegera; aktif
 * bila berlaku_sampai > batasSegera.
 */
export function batasStatus(sekarang: Date, ambangHari: number): { hariIni: TanggalKalender; batasSegera: TanggalKalender } {
  const hariIni = tanggalJakarta(sekarang);
  return { hariIni, batasSegera: tambahHari(hariIni, ambangHari) };
}

/** Awal bulan berjalan (tanggal 1 pukul 00.00 WIB) sebagai instan, untuk angka "bulan ini". */
export function awalBulanJakarta(sekarang: Date): Date {
  return new Date(`${tanggalJakarta(sekarang).slice(0, 7)}-01T00:00:00+07:00`);
}

/** Jumlah hari kalender (WIB) dari `sejak` sampai `sekarang`, minimal 0. */
export function hariSejak(sejak: Date, sekarang: Date): number {
  const a = new Date(`${tanggalJakarta(sejak)}T00:00:00Z`).getTime();
  const b = new Date(`${tanggalJakarta(sekarang)}T00:00:00Z`).getTime();
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

// ---------------------------------------------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------------------------------------------

/**
 * Satu sel CSV (RFC 4180). Sel yang diawali = + - @ tab atau CR diberi petik tunggal di depan supaya tidak dibaca
 * sebagai rumus oleh Excel/Sheets (CSV injection).
 */
export function selCsv(nilai: string | number | boolean | null | undefined): string {
  if (nilai === null || nilai === undefined) return "";
  let s = String(nilai);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Dokumen CSV lengkap dengan BOM UTF-8 (supaya Excel membaca huruf non-ASCII dengan benar) dan akhir baris CRLF. */
export function susunCsv(judul: string[], baris: Array<Array<string | number | boolean | null | undefined>>): string {
  return `﻿${[judul, ...baris].map((b) => b.map(selCsv).join(",")).join("\r\n")}\r\n`;
}

/** "1,2 MB", "320 KB" (B2 keterangan berkas bukti). */
export function formatUkuran(byte: number): string {
  if (byte >= 1024 * 1024) return `${(byte / 1024 / 1024).toLocaleString("id-ID", { maximumFractionDigits: 1 })} MB`;
  return `${Math.max(1, Math.round(byte / 1024)).toLocaleString("id-ID")} KB`;
}

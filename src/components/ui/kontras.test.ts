import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Rasio kontras WCAG 2.1 untuk pasangan warna teks/latar yang dipakai komponen.
// Nilai token dibaca langsung dari globals.css supaya tes ikut berubah bila token diubah.
const css = readFileSync(new URL("../../app/globals.css", import.meta.url), "utf8");
function token(nama: string): string {
  const m = css.match(new RegExp(`--color-${nama}:\\s*(#[0-9a-fA-F]{6})`));
  if (!m) throw new Error(`token ${nama} tidak ditemukan`);
  return m[1];
}
/** Titik paling terang gradien latar (--latar-publik, --latar-beranda). */
function gradienTerang(variabel = "--latar-publik"): string {
  const blok = css.match(new RegExp(`${variabel}:[^;]+;`))?.[0] ?? "";
  const semua = [...blok.matchAll(/#[0-9a-fA-F]{6}/g)].map((m) => m[0]);
  return semua.reduce((a, b) => (luminansi(b) > luminansi(a) ? b : a));
}

function luminansi(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Warna depan dengan opasitas alfa di atas latar (mis. bg-rose/70 di atas gradien). */
function campur(depan: string, latar: string, alfa: number): string {
  const kanal = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const [a, b] = [kanal(depan), kanal(latar)];
  return "#" + a.map((x, i) => Math.round(x * alfa + b[i] * (1 - alfa)).toString(16).padStart(2, "0")).join("");
}

export function rasio(a: string, b: string): number {
  const [l1, l2] = [luminansi(a), luminansi(b)].sort((x, y) => y - x);
  return (l1 + 0.05) / (l2 + 0.05);
}

// [teks, latar, keterangan, minimum] - 4.5 untuk teks biasa, 3 untuk teks besar/komponen UI.
const PASANGAN: Array<[string, string, string, number]> = [
  ["tinta", "keping-1", "isi keping", 4.5],
  ["tinta", "keping-4", "isi keping paling gelap", 4.5],
  ["teks-sekunder", "keping-4", "teks sekunder di keping 4", 4.5],
  ["teks-sekunder", "kertas", "teks sekunder di latar kertas", 4.5],
  ["crimson", "keping-4", "label field / tautan Ubah", 4.5],
  ["placeholder", "keping-1", "placeholder", 4.5],
  ["placeholder", "keping-2", "placeholder di keping 2", 4.5],
  ["bahaya-tua", "keping-1", "pesan galat", 4.5],
  ["bahaya-tua", "keping-4", "pesan galat di keping 4", 4.5],
  ["bahaya", "keping-4", "garis field bergalat (komponen UI)", 3],
  ["rose-muda", "tinta", "tombol utama", 4.5],
  ["tinta", "rose", "tombol utama di permukaan gelap / CTA navigasi", 4.5],
  ["putih", "bahaya", "tombol bahaya", 4.5],
  ["peringatan-teks", "peringatan-latar", "pil Menunggu", 4.5],
  ["sukses-tua", "sukses-latar", "pil Disetujui", 4.5],
  ["bahaya-tua", "bahaya-latar", "pil Ditolak", 4.5],
  ["teks-sekunder", "rose-muda", "pil netral", 4.5],
  ["rose-muda", "crimson", "pil crimson", 4.5],
  ["tinta", "putih-dingin", "navigasi atas", 4.5],
  ["teks-terang", "crimson-tua", "teks di sidebar / kartu gelap", 4.5],
  ["teks-terang-lembut", "crimson-tua", "teks lembut di kartu gelap", 4.5],
  ["teks-terang-lembut", "crimson", "peran pengguna di dasar sidebar", 4.5],
  ["tinta", "kertas", "item sidebar aktif", 4.5],
  ["crimson", "keping-1", "tonjolan/garis field", 3],
  // Halaman publik (tugas 4).
  ["tinta", "keping-3", "isi keping 3", 4.5],
  ["teks-sekunder", "keping-2", "meta/eyebrow di keping 2", 4.5],
  ["teks-sekunder", "keping-3", "meta/eyebrow di keping 3", 4.5],
  ["tinta-lembut", "keping-3", "paragraf di keping 3", 4.5],
  ["crimson", "keping-1", "tautan bergaris / tanggal kegiatan", 4.5],
  ["crimson", "keping-2", "tautan bergaris di keping 2", 4.5],
  ["crimson", "keping-3", "tautan bergaris di keping 3", 4.5],
  ["putih", "crimson", "chip aktif di permukaan terang / pagination bergaris", 4.5],
  ["sukses-tua", "keping-1", "pesan terkirim di formulir kontak", 4.5],
  // Kartu hasil N4, N6, H3 dan kartu kehadiran B3 (tugas 9).
  ["tinta", "sukses-latar", "judul kartu hijau (N4/N6/H3)", 4.5],
  ["tinta-lembut", "sukses-latar", "paragraf kartu hijau", 4.5],
  ["tinta", "peringatan-latar", "judul kartu kuning", 4.5],
  ["tinta-lembut", "peringatan-latar", "paragraf kartu kuning", 4.5],
  ["crimson", "peringatan-latar", "tautan Daftar jadi anggota di kartu kuning", 4.5],
  ["tinta", "bahaya-latar", "judul kartu Kode tidak ditemukan", 4.5],
  ["tinta-lembut", "bahaya-latar", "paragraf kartu merah", 4.5],
  ["putih", "sukses-tua", "ikon centang Sertifikat sah", 3],
  ["putih", "bahaya", "ikon seru Kode tidak ditemukan", 3],
  ["teks-terang", "crimson", "eyebrow/judul di atas latar crimson", 4.5],
  ["teks-sekunder", "admin-latar", "keterangan statistik admin (B1/B5/B9)", 4.5],
  ["crimson", "admin-latar", "eyebrow dan tautan di latar admin", 4.5],
  ["tinta-lembut", "admin-latar", "pil filter tidak aktif (B5/B9)", 4.5],
  ["crimson", "putih", "tautan aksi di baris kartu admin", 4.5],
  ["teks-sekunder", "putih", "baris kedua di kartu admin", 4.5],
];

describe("kontras WCAG AA", () => {
  it.each(PASANGAN)("%s di atas %s (%s)", (teks, latar, _ket, minimum) => {
    expect(rasio(token(teks), token(latar))).toBeGreaterThanOrEqual(minimum);
  });

  it("teks terang terbaca di titik paling terang gradien latar publik", () => {
    const latar = gradienTerang();
    expect(rasio(token("teks-terang"), latar)).toBeGreaterThanOrEqual(4.5);
    expect(rasio(token("teks-terang-lembut"), latar)).toBeGreaterThanOrEqual(4.5);
  });

  it("teks terang terbaca di titik paling terang gradien beranda", () => {
    const latar = gradienTerang("--latar-beranda");
    expect(rasio(token("teks-terang"), latar)).toBeGreaterThanOrEqual(4.5);
    expect(rasio(token("teks-terang-lembut"), latar)).toBeGreaterThanOrEqual(4.5);
  });

  it("chip tidak aktif (tinta di atas rose/70) terbaca di seluruh gradien latar", () => {
    for (const v of ["--latar-publik", "--latar-beranda"]) {
      const blok = css.match(new RegExp(`${v}:[^;]+;`))?.[0] ?? "";
      for (const [warna] of blok.matchAll(/#[0-9a-fA-F]{6}/g)) {
        expect(rasio(token("tinta"), campur(token("rose"), warna, 0.7))).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("pil abu admin (teks-sekunder di atas tinta/7% pada putih) dan pil filter tidak aktif", () => {
    const abu = campur(token("tinta"), token("putih"), 0.07);
    expect(rasio(token("teks-sekunder"), abu)).toBeGreaterThanOrEqual(4.5);
    expect(rasio(token("tinta-lembut"), campur(token("tinta"), token("admin-latar"), 0.07))).toBeGreaterThanOrEqual(4.5);
  });
});

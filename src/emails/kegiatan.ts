// Email kegiatan: konfirmasi daftar webinar (M2 kanan) dan sertifikat terbit (M3 kanan). Teks mengikuti board;
// placeholder kontak ([EMAIL RESMI], [Tautan grup]) diambil dari src/lib/navigasi.ts.
import { KONTAK } from "@/lib/navigasi";
import { namaSapaan } from "@/lib/pendaftaran/teks";
import {
  dokumen,
  esc,
  judul,
  keteranganKotak,
  kotak,
  nilaiBesar,
  paragrafHtml,
  pilLampiran,
  tautan,
  tebal,
  teksBiasa,
  tombol,
  ukuranKb,
  WARNA_EMAIL as W,
  type IsiEmail,
} from "./dasar";

/** M2 kanan: "Kamu terdaftar: [Judul webinar]". */
export function emailKonfirmasiWebinar(a: {
  judul: string;
  /** "Kamis, 10 Desember 2026 · 13.30 WIB" (WIB, Bahasa Indonesia). */
  waktu: string;
  /** Tautan webinar; kosong = belum diumumkan. */
  tautan: string | null;
  belumTelegram: boolean;
  /** Terisi bila email cocok dengan anggota aktif. */
  anggota: { nomor: string } | null;
  tautanKalender: string;
  tautanDaftar: string;
}): IsiEmail {
  const subjek = `Kamu terdaftar: ${a.judul}`;
  const tautanWebinar = a.tautan?.trim() || "[tautan webinar]";
  const telegram = `Belum bergabung di grup Telegram INAPR? Informasi terbaru dibagikan di sana: ${KONTAK.grupTelegram}.`;
  const aturanAnggota = a.anggota
    ? `Kamu terdaftar sebagai anggota INAPR (No. ${a.anggota.nomor}). Sertifikat bisa kamu klaim setelah kehadiranmu tercatat.`
    : null;
  const aturanUmum = "Webinar terbuka untuk umum. Sertifikat hanya untuk anggota INAPR yang hadir. Belum jadi anggota?";
  const teks = teksBiasa([
    "Pendaftaranmu diterima.",
    "",
    "WEBINAR",
    a.judul,
    a.waktu,
    `Tautan: ${tautanWebinar}`,
    "",
    ...(a.belumTelegram ? [telegram, ""] : []),
    aturanAnggota ?? `${aturanUmum} Daftar di inapr.org: ${a.tautanDaftar}`,
    "",
    `Tambahkan ke kalender: ${a.tautanKalender}`,
  ]);
  const html = dokumen({
    subjek,
    praheader: `${a.judul} · ${a.waktu}`,
    isi: [
      judul("Pendaftaranmu diterima."),
      kotak({
        nada: "rose",
        label: "Webinar",
        html: nilaiBesar(a.judul, { ukuran: 20 }) + paragrafHtml(`${esc(a.waktu)}<br>Tautan: ${tautan(tautanWebinar)}`, { jarakBawah: 0 }),
      }),
      a.belumTelegram
        ? paragrafHtml(`${tebal("Belum bergabung di grup Telegram INAPR?")} Informasi terbaru dibagikan di sana: ${tautan(KONTAK.grupTelegram)}.`, { jarakBawah: 10 })
        : "",
      paragrafHtml(aturanAnggota ? esc(aturanAnggota) : `${esc(aturanUmum)} ${tautan(a.tautanDaftar, "Daftar di inapr.org")}.`, {
        warna: W.tintaLembut,
        jarakBawah: 22,
      }),
      tombol(a.tautanKalender, "Tambahkan ke kalender"),
    ].join("\n"),
  });
  return { subjek, teks, html };
}

/** M3 kanan: "Sertifikat [Judul webinar] sudah terbit", PDF dilampirkan. */
export function emailSertifikat(a: {
  nama: string;
  judul: string;
  kode: string;
  namaBerkas: string;
  ukuranByte: number;
  /** Teks URL verifikasi tanpa skema, mis. "inapr.org/sertifikat". */
  teksVerifikasi: string;
  tautanAkun: string;
}): IsiEmail {
  const subjek = `Sertifikat ${a.judul} sudah terbit`;
  const sapaan = namaSapaan(a.nama);
  const periksa = `Siapa pun bisa memeriksanya di ${a.teksVerifikasi}.`;
  const teks = teksBiasa([
    `Sertifikatmu siap, ${sapaan}.`,
    "",
    `Kehadiranmu di ${a.judul} sudah tercatat. Sertifikat terlampir (${a.namaBerkas}, ${ukuranKb(a.ukuranByte)}).`,
    "",
    `Kode verifikasi: ${a.kode}`,
    periksa,
    "",
    `Unduh dari halaman anggota: ${a.tautanAkun}`,
  ]);
  const html = dokumen({
    subjek,
    praheader: `Kode verifikasi ${a.kode}. ${periksa}`,
    isi: [
      judul(`Sertifikatmu siap, ${sapaan}.`),
      paragrafHtml(`Kehadiranmu di ${tebal(a.judul)} sudah tercatat.`, { jarakBawah: 14 }),
      pilLampiran([{ nama: a.namaBerkas, ukuranByte: a.ukuranByte }]),
      kotak({ nada: "rose", label: "Kode verifikasi", html: nilaiBesar(a.kode, { mono: true, ukuran: 24 }) + keteranganKotak(esc(periksa)) }),
      tombol(a.tautanAkun, "Unduh dari halaman anggota"),
    ].join("\n"),
  });
  return { subjek, teks, html };
}

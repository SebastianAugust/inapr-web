// Email keanggotaan: pendaftaran diterima (setelah N8), sambutan dengan kartu dan surat terlampir (M1 kanan),
// penolakan (M2 kiri), pengingat masa berlaku (M3 kiri), dan hasil pemeriksaan perpanjangan (tanpa board sendiri,
// memakai kerangka dan gaya M1/M2).
import { KONTAK } from "@/lib/navigasi";
import { HARI_KERJA_PERIKSA, namaSapaan, periodeBiaya } from "@/lib/pendaftaran/teks";
import { formatRupiah, formatTanggalKalender } from "@/lib/publik/format";
import {
  daftarBernomor,
  dokumen,
  esc,
  FONT,
  judul,
  keteranganKotak,
  kotak,
  nilaiBesar,
  paragraf,
  paragrafHtml,
  pilLampiran,
  salam,
  tautan,
  teksBiasa,
  tombol,
  ukuranKb,
  WARNA_EMAIL as W,
  type IsiEmail,
} from "./dasar";

export type BerkasLampiran = { nama: string; ukuranByte: number };

const daftarLampiranTeks = (l: BerkasLampiran[]) => l.map((b) => `- ${b.nama} (${ukuranKb(b.ukuranByte)})`);

/** Email setelah formulir pendaftaran terkirim (N3): ringkasan dan janji pemeriksaan. */
export function emailPendaftaranDiterima(a: { nama: string; institusi: string; biaya: number }): IsiEmail {
  const subjek = "Pendaftaran INAPR diterima";
  const sapaan = namaSapaan(a.nama);
  const pembuka = `Pendaftaranmu sebagai anggota INAPR sudah kami terima. Pengurus akan memeriksa bukti pembayaranmu dalam ${HARI_KERJA_PERIKSA} hari kerja. Setelah disetujui, kartu anggota dan surat sambutan dikirim ke email ini.`;
  const ringkasan: Array<[string, string]> = [
    ["Nama", a.nama],
    ["Institusi", a.institusi],
    ["Biaya keanggotaan", formatRupiah(a.biaya)],
  ];
  const teks = teksBiasa([`Halo, ${sapaan}.`, "", pembuka, "", "Ringkasan pendaftaran:", ...ringkasan.map(([k, v]) => `- ${k}: ${v}`)]);
  const baris = ringkasan
    .map(
      ([k, v]) =>
        `<tr><td valign="top" style="width:150px;padding:4px 12px 4px 0;font-size:15px;line-height:1.5;color:${W.sekunder}">${esc(k)}</td><td valign="top" style="padding:4px 0;font-size:15px;line-height:1.5;font-weight:bold;color:${W.tinta}">${esc(v)}</td></tr>`,
    )
    .join("");
  const html = dokumen({
    subjek,
    praheader: "Pendaftaranmu sudah kami terima dan sedang menunggu pemeriksaan pengurus.",
    isi: [
      judul(`Halo, ${sapaan}.`),
      paragraf(pembuka, { jarakBawah: 20 }),
      kotak({
        nada: "rose",
        label: "Ringkasan pendaftaran",
        html: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="font-family:${FONT}">${baris}</table>`,
      }),
    ].join("\n"),
  });
  return { subjek, teks, html };
}

/** M1 kanan: "Selamat bergabung di INAPR", kartu-anggota.pdf dan surat-sambutan.pdf terlampir. */
export function emailSambutan(a: {
  nama: string;
  nomorAnggota: string;
  /** "YYYY-MM-DD" */
  berlakuSampai: string;
  tautanMasuk: string;
  penandatangan: { nama: string; jabatan: string };
  /** Berkas yang benar-benar dilampirkan; kosong bila PDF gagal dibuat (email tetap dikirim). */
  lampiran: BerkasLampiran[];
}): IsiEmail {
  const subjek = "Selamat bergabung di INAPR";
  const sapaan = namaSapaan(a.nama);
  const berlaku = `Berlaku sampai ${formatTanggalKalender(a.berlakuSampai)}`;
  const telegram = `Gabung grup Telegram INAPR: ${KONTAK.grupTelegram}.`;
  const ikuti = "Ikuti webinar berikutnya dan klaim sertifikatmu.";
  const teks = teksBiasa([
    `Selamat bergabung, ${sapaan}.`,
    "",
    "Pendaftaranmu sudah disetujui.",
    "",
    `Nomor anggota: ${a.nomorAnggota}`,
    berlaku,
    "",
    ...(a.lampiran.length ? ["Terlampir:", ...daftarLampiranTeks(a.lampiran), ""] : []),
    "Langkah berikutnya",
    `1. Masuk ke halaman anggota untuk mengunduh ulang kartumu: ${a.tautanMasuk}`,
    `2. ${telegram}`,
    `3. ${ikuti}`,
    "",
    "Salam,",
    a.penandatangan.nama,
    a.penandatangan.jabatan,
  ]);
  const html = dokumen({
    subjek,
    praheader: `Nomor anggotamu ${a.nomorAnggota}. ${berlaku}.`,
    isi: [
      judul(`Selamat bergabung, ${sapaan}.`),
      paragraf("Pendaftaranmu sudah disetujui.", { jarakBawah: 18 }),
      kotak({ nada: "rose", label: "Nomor anggota", html: nilaiBesar(a.nomorAnggota, { mono: true }) + keteranganKotak(esc(berlaku)) }),
      ...(a.lampiran.length ? [paragraf("Terlampir:", { jarakBawah: 8 }), pilLampiran(a.lampiran)] : []),
      paragrafHtml(`<strong style="font-weight:bold">Langkah berikutnya</strong>`, { jarakBawah: 8 }),
      daftarBernomor([
        `Masuk ke ${tautan(a.tautanMasuk, "halaman anggota")} untuk mengunduh ulang kartumu.`,
        `Gabung grup Telegram INAPR: ${tautan(KONTAK.grupTelegram)}.`,
        esc(ikuti),
      ]),
      salam(a.penandatangan),
    ].join("\n"),
  });
  return { subjek, teks, html };
}

/** M2 kiri: "Pendaftaran keanggotaan INAPR belum dapat disetujui". */
export function emailPenolakan(a: { nama: string; alasan: string; tautanDaftar: string }): IsiEmail {
  const subjek = "Pendaftaran keanggotaan INAPR belum dapat disetujui";
  const sapaan = namaSapaan(a.nama);
  const pembuka = "Terima kasih sudah mendaftar. Pendaftaranmu belum dapat kami setujui.";
  const ulang = "Kamu bisa mendaftar lagi dengan data yang sudah diperbaiki. Pembayaran yang sama tetap bisa dipakai.";
  const tanya = `Ada pertanyaan? Balas lewat ${KONTAK.email}.`;
  const teks = teksBiasa([`Halo, ${sapaan}.`, "", pembuka, "", "Alasan dari pengurus:", a.alasan, "", ulang, "", `Daftar lagi: ${a.tautanDaftar}`, "", tanya]);
  const html = dokumen({
    subjek,
    praheader: pembuka,
    isi: [
      judul(`Halo, ${sapaan}.`),
      paragraf(pembuka, { jarakBawah: 18 }),
      kotak({ nada: "bahaya", label: "Alasan dari pengurus", html: paragrafHtml(esc(a.alasan).replace(/\r?\n/g, "<br>"), { jarakBawah: 0 }) }),
      paragraf(ulang, { jarakBawah: 20 }),
      tombol(a.tautanDaftar, "Daftar lagi"),
      paragraf(tanya, { warna: W.sekunder, ukuran: 14, jarakBawah: 8 }),
    ].join("\n"),
  });
  return { subjek, teks, html };
}

/** "berakhir 7 hari lagi", "berakhir besok", "berakhir hari ini". */
export function frasaSisaHari(hari: number): string {
  if (hari <= 0) return "berakhir hari ini";
  if (hari === 1) return "berakhir besok";
  return `berakhir ${hari} hari lagi`;
}

/** M3 kiri: "Keanggotaan INAPR berakhir [N] hari lagi". */
export function emailPengingat(a: {
  nomorAnggota: string;
  /** "YYYY-MM-DD" */
  berlakuSampai: string;
  /** Sisa hari sampai berlakuSampai (0 = hari ini hari terakhir). */
  sisaHari: number;
  biaya: number;
  lamaBerlakuBulan: number;
  tautanPerpanjang: string;
}): IsiEmail {
  const subjek = `Keanggotaan INAPR ${frasaSisaHari(a.sisaHari)}`;
  const tanggal = formatTanggalKalender(a.berlakuSampai);
  const ajakan = `Perpanjang ${formatRupiah(a.biaya)} ${periodeBiaya(a.lamaBerlakuBulan)} supaya kartu dan sertifikatmu tetap berlaku. Nomor anggotamu tidak berubah.`;
  const abaikan = "Sudah memperpanjang? Abaikan email ini.";
  const teks = teksBiasa([
    "Keanggotaanmu segera berakhir.",
    "",
    `Berlaku sampai: ${tanggal}`,
    `Nomor anggota ${a.nomorAnggota}`,
    "",
    ajakan,
    "",
    `Perpanjang keanggotaan: ${a.tautanPerpanjang}`,
    "",
    abaikan,
  ]);
  const html = dokumen({
    subjek,
    praheader: `Berlaku sampai ${tanggal}. ${ajakan}`,
    isi: [
      judul("Keanggotaanmu segera berakhir."),
      kotak({ nada: "peringatan", label: "Berlaku sampai", html: nilaiBesar(tanggal) + keteranganKotak(`Nomor anggota ${esc(a.nomorAnggota)}`) }),
      paragraf(ajakan, { jarakBawah: 20 }),
      tombol(a.tautanPerpanjang, "Perpanjang keanggotaan"),
      paragraf(abaikan, { warna: W.sekunder, ukuran: 14, jarakBawah: 8 }),
    ].join("\n"),
  });
  return { subjek, teks, html };
}

/** Perpanjangan diterima admin (B9): masa berlaku baru dan kartu baru terlampir (janji di H4). */
export function emailPerpanjanganDiterima(a: {
  nama: string;
  nomorAnggota: string;
  /** "YYYY-MM-DD" */
  berlakuSampai: string;
  tautanAkun: string;
  lampiran: BerkasLampiran[];
}): IsiEmail {
  const subjek = "Perpanjangan keanggotaan INAPR diterima";
  const sapaan = namaSapaan(a.nama);
  const tanggal = formatTanggalKalender(a.berlakuSampai);
  const pembuka = "Pembayaran perpanjanganmu sudah diperiksa dan diterima. Nomor anggotamu tetap sama.";
  const teks = teksBiasa([
    `Terima kasih, ${sapaan}.`,
    "",
    pembuka,
    "",
    `Berlaku sampai: ${tanggal}`,
    `Nomor anggota ${a.nomorAnggota}`,
    "",
    ...(a.lampiran.length ? ["Terlampir:", ...daftarLampiranTeks(a.lampiran), ""] : []),
    `Buka halaman anggota: ${a.tautanAkun}`,
  ]);
  const html = dokumen({
    subjek,
    praheader: `Keanggotaanmu berlaku sampai ${tanggal}.`,
    isi: [
      judul(`Terima kasih, ${sapaan}.`),
      paragraf(pembuka, { jarakBawah: 18 }),
      kotak({ nada: "rose", label: "Berlaku sampai", html: nilaiBesar(tanggal) + keteranganKotak(`Nomor anggota ${esc(a.nomorAnggota)}`) }),
      ...(a.lampiran.length ? [paragraf("Terlampir:", { jarakBawah: 8 }), pilLampiran(a.lampiran)] : []),
      tombol(a.tautanAkun, "Buka halaman anggota"),
    ].join("\n"),
  });
  return { subjek, teks, html };
}

/** Perpanjangan ditolak admin (B9) dengan alasan; masa berlaku tidak berubah. */
export function emailPerpanjanganDitolak(a: { nama: string; alasan: string; tautanPerpanjang: string }): IsiEmail {
  const subjek = "Pembayaran perpanjangan INAPR belum dapat diterima";
  const sapaan = namaSapaan(a.nama);
  const pembuka = "Bukti pembayaran perpanjanganmu belum dapat kami terima. Masa berlakumu tidak berubah.";
  const ulang = "Kamu bisa mengirim bukti pembayaran lagi dari halaman anggota.";
  const tanya = `Ada pertanyaan? Balas lewat ${KONTAK.email}.`;
  const teks = teksBiasa([`Halo, ${sapaan}.`, "", pembuka, "", "Alasan dari pengurus:", a.alasan, "", ulang, `Kirim bukti lagi: ${a.tautanPerpanjang}`, "", tanya]);
  const html = dokumen({
    subjek,
    praheader: pembuka,
    isi: [
      judul(`Halo, ${sapaan}.`),
      paragraf(pembuka, { jarakBawah: 18 }),
      kotak({ nada: "bahaya", label: "Alasan dari pengurus", html: paragrafHtml(esc(a.alasan).replace(/\r?\n/g, "<br>"), { jarakBawah: 0 }) }),
      paragraf(ulang, { jarakBawah: 20 }),
      tombol(a.tautanPerpanjang, "Kirim bukti lagi"),
      paragraf(tanya, { warna: W.sekunder, ukuran: 14, jarakBawah: 8 }),
    ].join("\n"),
  });
  return { subjek, teks, html };
}

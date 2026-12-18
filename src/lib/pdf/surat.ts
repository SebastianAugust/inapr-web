// Surat sambutan anggota baru (lampiran M1, tombol "Surat sambutan" H2). A4 tegak, tidak punya board sendiri:
// memakai warna dan huruf N5 (kepala crimson bergradasi dengan pil INAPR, isi kertas putih, tanda tangan seperti
// sertifikat). Isinya hanya fakta keanggotaan; teks kontak memakai placeholder dari src/lib/navigasi.ts.
import "server-only";
import { DESKRIPSI_ORGANISASI, KONTAK } from "@/lib/navigasi";
import { formatTanggal, formatTanggalKalender } from "@/lib/publik/format";
import type { TanggalKalender } from "@/lib/domain/tanggal";
import { dokumenBaru, isiGradien, isiPersegi, lintasanPersegi, pangkas, paragrafPdf, sematkanGambar, sudutSama, tulis, warna, WARNA } from "./dasar";

export type DataSurat = {
  nama: string;
  institusi: string;
  nomorAnggota: string;
  /** Tanggal persetujuan (surat bertanggal hari itu). */
  disetujuiPada: Date;
  berlakuSampai: TanggalKalender;
  penandatangan: { nama: string; jabatan: string; ttd: Uint8Array | null };
};

const LEBAR = 595.28;
const TINGGI = 841.89;
const TEPI = 64;

export async function buatSuratPdf(d: DataSurat): Promise<Uint8Array> {
  const { doc, font } = await dokumenBaru(`Surat sambutan anggota INAPR ${d.nomorAnggota}`);
  const page = doc.addPage([LEBAR, TINGGI]);
  const lebarIsi = LEBAR - TEPI * 2;

  // Kepala crimson dengan pil logo, seperti kepala email M1.
  const tinggiKepala = 96;
  isiGradien(doc, page, {
    x0: 0,
    y0: TINGGI,
    x1: LEBAR,
    y1: TINGGI - tinggiKepala,
    dari: WARNA.crimsonTua,
    ke: WARNA.crimson,
    potong: lintasanPersegi(0, TINGGI - tinggiKepala, LEBAR, tinggiKepala, sudutSama(0)),
  });
  isiPersegi(page, TEPI, TINGGI - 62, 74, 28, sudutSama(8), WARNA.putih);
  tulis(page, "INAPR", { x: TEPI + 37, y: TINGGI - 53, font: font.bold, ukuran: 13, warna: WARNA.crimson, rata: "tengah", jarak: 1.6 });
  tulis(page, "SURAT SAMBUTAN", { x: LEBAR - TEPI, y: TINGGI - 52, font: font.mono, ukuran: 9, warna: WARNA.teksTerang, rata: "kanan", jarak: 1.4 });

  let y = TINGGI - tinggiKepala - 56;
  tulis(page, formatTanggal(d.disetujuiPada), { x: LEBAR - TEPI, y, font: font.regular, ukuran: 11, warna: WARNA.teksSekunder, rata: "kanan" });

  y -= 34;
  tulis(page, "Kepada", { x: TEPI, y, font: font.regular, ukuran: 11, warna: WARNA.teksSekunder });
  y -= 20;
  tulis(page, pangkas(font.bold, d.nama, 14, lebarIsi), { x: TEPI, y, font: font.bold, ukuran: 14, warna: WARNA.tinta });
  y -= 17;
  tulis(page, pangkas(font.regular, d.institusi, 11, lebarIsi), { x: TEPI, y, font: font.regular, ukuran: 11, warna: WARNA.tintaLembut });

  y -= 48;
  tulis(page, "Selamat bergabung di INAPR.", { x: TEPI, y, font: font.bold, ukuran: 22, warna: WARNA.tinta });

  const isi = { ukuran: 12, jarakBaris: 19, lebarMaks: lebarIsi, warna: WARNA.tinta, rata: "kiri" as const, x: TEPI };
  y -= 34;
  y = paragrafPdf(
    page,
    [
      { teks: "Dengan senang hati kami sampaikan bahwa pendaftaranmu sebagai anggota", font: font.regular },
      { teks: DESKRIPSI_ORGANISASI.replace(/\.$/, ""), font: font.regular },
      { teks: "(INAPR) telah disetujui pada", font: font.regular },
      { teks: `${formatTanggal(d.disetujuiPada)}.`, font: font.regular, utuh: true },
    ],
    { ...isi, y },
  );

  // Kotak nomor anggota dan masa berlaku (rose muda, seperti kotak M1).
  const tinggiKotak = 84;
  y -= 30;
  isiPersegi(page, TEPI, y - tinggiKotak, lebarIsi, tinggiKotak, sudutSama(14), WARNA.roseMuda);
  tulis(page, "NOMOR ANGGOTA", { x: TEPI + 20, y: y - 24, font: font.mono, ukuran: 8.5, warna: WARNA.crimson, jarak: 1.4 });
  tulis(page, d.nomorAnggota, { x: TEPI + 20, y: y - 52, font: font.mono, ukuran: 22, warna: WARNA.tinta });
  tulis(page, `Berlaku sampai ${formatTanggalKalender(d.berlakuSampai)}`, { x: TEPI + 20, y: y - 70, font: font.regular, ukuran: 10.5, warna: WARNA.teksSekunder });
  y -= tinggiKotak;

  y -= 34;
  y = paragrafPdf(
    page,
    [
      {
        teks: "Sebagai anggota, kamu dapat mengikuti kegiatan INAPR, mengklaim sertifikat kehadiran webinar, dan mengunduh ulang kartu anggota serta surat ini dari halaman anggota.",
        font: font.regular,
      },
    ],
    { ...isi, y },
  );
  y -= 26;
  tulis(page, "Salam,", { x: TEPI, y, font: font.regular, ukuran: 12, warna: WARNA.tinta });

  // Tanda tangan (PNG dari Pengaturan) bila ada, lalu garis, nama, dan jabatan.
  y -= 12;
  const tinggiTtd = 56;
  if (d.penandatangan.ttd) {
    const ttd = await sematkanGambar(doc, d.penandatangan.ttd);
    if (ttd) {
      const skala = Math.min(tinggiTtd / ttd.height, 180 / ttd.width);
      page.drawImage(ttd, { x: TEPI, y: y - ttd.height * skala, width: ttd.width * skala, height: ttd.height * skala });
    }
  }
  y -= tinggiTtd + 8;
  page.drawLine({ start: { x: TEPI, y }, end: { x: TEPI + 200, y }, thickness: 0.8, color: WARNA.tinta });
  y -= 18;
  tulis(page, pangkas(font.bold, d.penandatangan.nama, 12, lebarIsi), { x: TEPI, y, font: font.bold, ukuran: 12, warna: WARNA.tinta });
  y -= 16;
  tulis(page, pangkas(font.regular, d.penandatangan.jabatan, 11, lebarIsi), { x: TEPI, y, font: font.regular, ukuran: 11, warna: WARNA.crimson });

  // Kaki: alamat dan kontak (placeholder sampai diisi).
  isiPersegi(page, 0, 0, LEBAR, 54, sudutSama(0), warna("#F7EEEF"));
  tulis(page, `INAPR · ${KONTAK.alamat} · ${KONTAK.email}`, { x: TEPI, y: 24, font: font.regular, ukuran: 9.5, warna: WARNA.teksSekunder });

  return doc.save();
}

// Kartu anggota PDF (N5 atas). Ukuran ID-1 (85,6 x 54 mm, seukuran kartu ATM) supaya bisa dicetak dan dipotong.
// Tata letak diturunkan dari board N5: kartu 770 x 486 px; semua posisi di bawah ditulis dalam px board lalu
// diskalakan. Foto hanya digambar bila ada (kartu lama tanpa foto tetap sah dan tata letaknya tidak berlubang).
import "server-only";
import { formatTanggalKalender } from "@/lib/publik/format";
import type { TanggalKalender } from "@/lib/domain/tanggal";
import {
  denganPotongan,
  dokumenBaru,
  gambarQr,
  isiGradien,
  isiPersegi,
  lintasanPersegi,
  pangkas,
  sematkanGambar,
  sudutSama,
  tulis,
  ukuranMuat,
  warna,
  WARNA,
} from "./dasar";

export type DataKartu = {
  nama: string;
  institusi: string;
  nomorAnggota: string;
  berlakuSampai: TanggalKalender;
  /** Bytes foto JPG/PNG atau null (kartu tanpa foto). */
  foto: Uint8Array | null;
  penandatangan: { nama: string; jabatan: string; ttd: Uint8Array | null };
  /** URL halaman cek keanggotaan (isi QR). */
  urlVerifikasi: string;
};

const LEBAR = 242.65; // 85,6 mm
const PX = LEBAR / 770;
const TINGGI = 486 * PX;

const x = (px: number) => px * PX;
/** Garis dasar/atas dalam px board (dari atas kartu) ke y PDF. */
const y = (px: number) => TINGGI - px * PX;
const u = (px: number) => px * PX;

export async function buatKartuPdf(d: DataKartu): Promise<Uint8Array> {
  const { doc, font } = await dokumenBaru(`Kartu anggota INAPR ${d.nomorAnggota}`);
  doc.setSubject("Kartu anggota INAPR");
  const page = doc.addPage([LEBAR, TINGGI]);

  // Latar gradien crimson tua (kiri atas) ke crimson terang (kanan bawah), sesuai board.
  isiGradien(doc, page, {
    x0: 0,
    y0: TINGGI,
    x1: LEBAR,
    y1: 0,
    dari: warna("#4D1020"),
    ke: warna("#AD475C"),
    potong: lintasanPersegi(0, 0, LEBAR, TINGGI, sudutSama(0)),
  });

  // Logo (sementara teks, sama dengan komponen Logo situs) di pil putih.
  isiPersegi(page, x(40), y(36 + 36), u(89), u(36), sudutSama(u(10)), WARNA.putih);
  tulis(page, "INAPR", { x: x(40 + 44.5), y: y(36 + 23.5), font: font.bold, ukuran: u(15), warna: WARNA.crimson, rata: "tengah", jarak: u(1.2) });

  tulis(page, "KARTU ANGGOTA", { x: x(730), y: y(59), font: font.mono, ukuran: u(14), warna: WARNA.teksTerang, rata: "kanan", jarak: u(2.2) });
  tulis(page, "INAPR.ORG", { x: x(730), y: y(84), font: font.mono, ukuran: u(12), warna: WARNA.teksTerangLembut, rata: "kanan", jarak: u(1.8) });

  // Foto (keping: sudut kiri atas dan kanan bawah membulat besar).
  const lebarKiri = d.foto ? 540 : 660;
  if (d.foto) {
    const img = await sematkanGambar(doc, d.foto);
    if (img) {
      const bx = x(598);
      const by = y(136 + 160);
      const bw = u(129);
      const bh = u(160);
      const skala = Math.max(bw / img.width, bh / img.height);
      const iw = img.width * skala;
      const ih = img.height * skala;
      denganPotongan(page, bx, by, bw, bh, { kiriAtas: u(40), kananAtas: u(12), kananBawah: u(40), kiriBawah: u(12) }, () => {
        page.drawImage(img, { x: bx + (bw - iw) / 2, y: by + (bh - ih) / 2, width: iw, height: ih });
      });
    }
  }

  // Nama, institusi, nomor.
  const ukuranNama = ukuranMuat(font.bold, d.nama, u(44), u(24), x(lebarKiri - 40));
  tulis(page, pangkas(font.bold, d.nama, ukuranNama, x(lebarKiri - 40)), { x: x(40), y: y(230), font: font.bold, ukuran: ukuranNama, warna: WARNA.putih });
  tulis(page, pangkas(font.regular, d.institusi, u(20), x(lebarKiri - 40)), { x: x(40), y: y(266), font: font.regular, ukuran: u(20), warna: WARNA.teksTerangLembut });
  tulis(page, d.nomorAnggota, { x: x(40), y: y(329), font: font.mono, ukuran: u(32), warna: WARNA.teksTerang, jarak: u(0.5) });

  // Berlaku sampai.
  tulis(page, "Berlaku sampai", { x: x(40), y: y(418), font: font.regular, ukuran: u(16), warna: WARNA.teksTerangLembut });
  tulis(page, formatTanggalKalender(d.berlakuSampai), { x: x(40), y: y(447), font: font.bold, ukuran: u(21), warna: WARNA.putih });

  // QR cek keanggotaan di kotak putih, di antara masa berlaku dan tanda tangan.
  isiPersegi(page, x(424), y(344 + 108), u(108), u(108), sudutSama(u(12)), WARNA.putih);
  gambarQr(page, d.urlVerifikasi, { x: x(424), y: y(344 + 108), sisi: u(108), warna: WARNA.tinta });

  // Tanda tangan.
  if (d.penandatangan.ttd) {
    const ttd = await sematkanGambar(doc, d.penandatangan.ttd);
    if (ttd) {
      const tinggi = u(46);
      const lebar = Math.min(u(170), (ttd.width / ttd.height) * tinggi);
      page.drawImage(ttd, { x: x(641.5) - lebar / 2, y: y(405), width: lebar, height: (ttd.height / ttd.width) * lebar });
    }
  }
  page.drawLine({ start: { x: x(556), y: y(407) }, end: { x: x(727), y: y(407) }, thickness: u(1.2), color: WARNA.teksTerangLembut, opacity: 0.75 });
  tulis(page, pangkas(font.bold, d.penandatangan.nama, u(14), u(240)), { x: x(727), y: y(429), font: font.bold, ukuran: u(14), warna: WARNA.putih, rata: "kanan" });
  tulis(page, pangkas(font.regular, d.penandatangan.jabatan, u(14), u(240)), { x: x(727), y: y(450), font: font.regular, ukuran: u(14), warna: WARNA.teksTerangLembut, rata: "kanan" });

  return doc.save();
}

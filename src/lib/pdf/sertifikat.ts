// Sertifikat kehadiran PDF (N5 bawah). A4 mendatar; posisi ditulis dalam px board (sertifikat 820 x 580 px) lalu
// diskalakan. Bingkai crimson dengan keping puzzle di tengah atas dan bawah, kertas putih hangat, garis rose di
// dalamnya, QR + kode verifikasi di kiri bawah, tanda tangan di kanan bawah.
import "server-only";
import { formatTanggal } from "@/lib/publik/format";
import {
  dokumenBaru,
  gambarQr,
  isiLingkaran,
  isiPersegi,
  lintasanPersegi,
  pangkas,
  paragrafTengah,
  sematkanGambar,
  sudutSama,
  tulis,
  ukuranMuat,
  warna,
  WARNA,
} from "./dasar";
import { popGraphicsState, pushGraphicsState, setLineWidth, setStrokingRgbColor, stroke } from "pdf-lib";

export type DataSertifikat = {
  nama: string;
  nomorAnggota: string;
  judulKegiatan: string;
  /** "webinar", "seminar", "workshop" (huruf kecil, dipakai di kalimat). */
  jenisKegiatan: string;
  /** Waktu mulai kegiatan. */
  tanggalKegiatan: Date;
  kode: string;
  urlVerifikasi: string;
  /** Teks URL pendek di bawah kode, mis. "inapr.org/sertifikat/SERT-...". */
  teksUrl: string;
  penandatangan: { nama: string; jabatan: string; ttd: Uint8Array | null };
};

const LEBAR = 841.89;
const TINGGI = 595.28;
const PX = LEBAR / 820;

const x = (px: number) => px * PX;
const y = (px: number) => TINGGI - px * PX;
const u = (px: number) => px * PX;

export async function buatSertifikatPdf(d: DataSertifikat): Promise<Uint8Array> {
  const { doc, font } = await dokumenBaru(`Sertifikat ${d.kode}`);
  doc.setSubject(`Sertifikat kehadiran: ${d.judulKegiatan}`);
  doc.setKeywords([d.kode, "INAPR", "sertifikat"]);
  const page = doc.addPage([LEBAR, TINGGI]);

  // Bingkai crimson, kertas, dan garis rose.
  const tepi = { kiriAtas: u(36), kananAtas: u(10), kananBawah: u(36), kiriBawah: u(10) };
  isiPersegi(page, 0, 0, LEBAR, TINGGI, tepi, warna("#832034"));
  isiPersegi(page, u(13), u(13), LEBAR - u(26), TINGGI - u(26), { kiriAtas: u(26), kananAtas: u(6), kananBawah: u(26), kiriBawah: u(6) }, WARNA.kertas);
  page.pushOperators(
    pushGraphicsState(),
    setStrokingRgbColor(0.93, 0.72, 0.78),
    setLineWidth(u(1.4)),
    ...lintasanPersegi(u(29), u(29), LEBAR - u(58), TINGGI - u(58), { kiriAtas: u(20), kananAtas: u(6), kananBawah: u(22), kiriBawah: u(6) }),
    stroke(),
    popGraphicsState(),
  );

  // Keping puzzle tengah atas dan bawah (tonjolan bingkai ke dalam kertas).
  isiPersegi(page, x(406), y(20), u(16), u(20), sudutSama(0), warna("#861E35"));
  isiLingkaran(page, x(414), y(25), u(18), warna("#861E35"));
  isiPersegi(page, x(397), y(580), u(16), u(20), sudutSama(0), warna("#861E35"));
  isiLingkaran(page, x(405), y(555), u(18), warna("#861E35"));

  // Logo (teks sementara, sama dengan situs).
  tulis(page, "INAPR", { x: x(69), y: y(72), font: font.bold, ukuran: u(15), warna: WARNA.crimson, jarak: u(1.4) });

  tulis(page, "SERTIFIKAT KEHADIRAN", { x: x(410), y: y(153), font: font.mono, ukuran: u(12), warna: WARNA.crimson, rata: "tengah", jarak: u(3.6) });
  tulis(page, "diberikan kepada", { x: x(410), y: y(200), font: font.regular, ukuran: u(17), warna: WARNA.teksSekunder, rata: "tengah" });

  const ukuranNama = ukuranMuat(font.bold, d.nama, u(48), u(26), u(660));
  tulis(page, pangkas(font.bold, d.nama, ukuranNama, u(660)), { x: x(410), y: y(262), font: font.bold, ukuran: ukuranNama, warna: WARNA.tinta, rata: "tengah" });
  tulis(page, `Anggota INAPR No. ${d.nomorAnggota}`, { x: x(410), y: y(292), font: font.mono, ukuran: u(14), warna: WARNA.crimson, rata: "tengah", jarak: u(0.4) });

  paragrafTengah(
    page,
    [
      { teks: `atas kehadirannya dalam ${d.jenisKegiatan}`, font: font.regular },
      { teks: d.judulKegiatan, font: font.bold },
      { teks: "yang diselenggarakan pada", font: font.regular },
      { teks: `${formatTanggal(d.tanggalKegiatan)}.`, font: font.regular, utuh: true },
    ],
    { cx: x(410), y: y(339), ukuran: u(17), jarakBaris: u(25), lebarMaks: u(540), warna: WARNA.tinta, maksBaris: 4 },
  );

  // QR verifikasi + kode.
  page.pushOperators(
    pushGraphicsState(),
    setStrokingRgbColor(WARNA.tinta.red, WARNA.tinta.green, WARNA.tinta.blue),
    setLineWidth(u(1.6)),
    ...lintasanPersegi(x(79), y(441 + 74), u(74), u(74), sudutSama(u(8))),
    stroke(),
    popGraphicsState(),
  );
  gambarQr(page, d.urlVerifikasi, { x: x(81), y: y(441 + 72), sisi: u(70), warna: WARNA.tinta });
  tulis(page, `No. ${d.kode}`, { x: x(167), y: y(474), font: font.mono, ukuran: u(10.5), warna: WARNA.tintaLembut });
  tulis(page, pangkas(font.mono, d.teksUrl, u(10.5), u(330)), { x: x(167), y: y(490), font: font.mono, ukuran: u(10.5), warna: WARNA.teksSekunder });

  // Tanda tangan.
  if (d.penandatangan.ttd) {
    const ttd = await sematkanGambar(doc, d.penandatangan.ttd);
    if (ttd) {
      const tinggiMaks = u(54);
      const lebarMaks = u(180);
      const skala = Math.min(tinggiMaks / ttd.height, lebarMaks / ttd.width);
      page.drawImage(ttd, { x: x(647) - (ttd.width * skala) / 2, y: y(472), width: ttd.width * skala, height: ttd.height * skala });
    }
  }
  page.drawLine({ start: { x: x(553), y: y(475) }, end: { x: x(741), y: y(475) }, thickness: u(1), color: WARNA.tintaLembut });
  tulis(page, pangkas(font.bold, d.penandatangan.nama, u(13), u(220)), { x: x(647), y: y(495), font: font.bold, ukuran: u(13), warna: WARNA.tinta, rata: "tengah" });
  tulis(page, pangkas(font.regular, d.penandatangan.jabatan, u(13), u(220)), { x: x(647), y: y(514), font: font.regular, ukuran: u(13), warna: WARNA.crimson, rata: "tengah" });

  return doc.save();
}

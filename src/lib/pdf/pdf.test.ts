// Tes pembuat PDF: dokumen bisa dibuka ulang, ukuran halaman benar, font Space Grotesk dan IBM Plex Mono tersemat
// (FontFile2), teks bisa diekstrak (ToUnicode), dan kartu tanpa foto tetap jadi. Set PDF_KELUAR=<folder> untuk
// menyimpan contoh PDF dan memeriksanya di pembaca PDF.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { inflateSync } from "node:zlib";
import { PDFDocument } from "pdf-lib";
import sharp from "sharp";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { buatKartuPdf } from "./kartu";
import { buatSertifikatPdf } from "./sertifikat";

const keluar = process.env.PDF_KELUAR;
function simpan(nama: string, isi: Uint8Array) {
  if (!keluar) return;
  mkdirSync(keluar, { recursive: true });
  writeFileSync(path.join(keluar, nama), isi);
}

/** Semua teks dalam PDF (stream didekompresi) untuk memeriksa nama font tersemat. */
function isiMentah(pdf: Uint8Array): string {
  const s = Buffer.from(pdf).toString("latin1");
  const bagian: string[] = [s];
  const re = /stream\r?\n/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    const akhir = s.indexOf("endstream", m.index);
    try {
      bagian.push(inflateSync(Buffer.from(s.slice(m.index + m[0].length, akhir), "latin1")).toString("latin1"));
    } catch {
      // stream tidak terkompresi atau bukan Flate
    }
  }
  return bagian.join("\n");
}

async function fotoUji(): Promise<Uint8Array> {
  return new Uint8Array(
    await sharp({ create: { width: 300, height: 400, channels: 3, background: { r: 230, g: 160, b: 170 } } })
      .jpeg()
      .toBuffer(),
  );
}

const PENANDATANGAN = { nama: "[Nama Ketua]", jabatan: "President INAPR", ttd: null };

describe("PDF kartu anggota dan sertifikat", () => {
  it("kartu anggota: ukuran ID-1, font tersemat, dengan dan tanpa foto", async () => {
    const data = {
      nama: "Anindya Putri, M.Kom.",
      institusi: "Universitas [Nama]",
      nomorAnggota: "20261210001",
      berlakuSampai: "2027-12-10",
      penandatangan: PENANDATANGAN,
      urlVerifikasi: "https://inapr.org/anggota/cek/7K2M9QXA4B",
    };
    const denganFoto = await buatKartuPdf({ ...data, foto: await fotoUji() });
    const tanpaFoto = await buatKartuPdf({ ...data, foto: null });
    simpan("kartu-foto.pdf", denganFoto);
    simpan("kartu-tanpa-foto.pdf", tanpaFoto);

    for (const pdf of [denganFoto, tanpaFoto]) {
      const doc = await PDFDocument.load(pdf);
      expect(doc.getPageCount()).toBe(1);
      const { width, height } = doc.getPage(0).getSize();
      expect(width).toBeCloseTo(242.65, 1); // 85,6 mm
      expect(height).toBeGreaterThan(152);
      expect(height).toBeLessThan(154);
      expect(doc.getTitle()).toBe("Kartu anggota INAPR 20261210001");
      const mentah = isiMentah(pdf);
      expect(mentah).toMatch(/\/BaseFont \/SpaceGrotesk-Bold(-\d+)?\b/);
      expect(mentah).toMatch(/\/BaseFont \/IBMPlexMono-Regular(-\d+)?\b/);
      expect(mentah).toContain("/FontFile2");
      expect(mentah).toContain("/ToUnicode");
    }
    expect(isiMentah(denganFoto)).toContain("/Subtype /Image");
    expect(isiMentah(tanpaFoto)).not.toContain("/Subtype /Image");
  });

  it("sertifikat: A4 mendatar, judul panjang tetap jadi, font tersemat", async () => {
    const pdf = await buatSertifikatPdf({
      nama: "Anindya Putri, M.Kom.",
      nomorAnggota: "20261210001",
      judulKegiatan: "Pengenalan Pola untuk Citra Medis: Dari Segmentasi hingga Diagnosis Berbantuan Komputer di Rumah Sakit Daerah",
      jenisKegiatan: "webinar",
      tanggalKegiatan: new Date("2026-12-10T03:00:00Z"),
      kode: "SERT-7K2M9QXA4B",
      urlVerifikasi: "https://inapr.org/sertifikat/SERT-7K2M9QXA4B",
      teksUrl: "inapr.org/sertifikat/SERT-7K2M9QXA4B",
      penandatangan: PENANDATANGAN,
    });
    simpan("sertifikat.pdf", pdf);
    const doc = await PDFDocument.load(pdf);
    const { width, height } = doc.getPage(0).getSize();
    expect(width).toBeCloseTo(841.89, 1);
    expect(height).toBeCloseTo(595.28, 1);
    expect(doc.getTitle()).toBe("Sertifikat SERT-7K2M9QXA4B");
    const mentah = isiMentah(pdf);
    expect(mentah).toMatch(/\/BaseFont \/SpaceGrotesk-Regular(-\d+)?\b/);
    expect(mentah).toMatch(/\/BaseFont \/SpaceGrotesk-Bold(-\d+)?\b/);
    expect(mentah).toContain("/FontFile2");
    expect(pdf.byteLength).toBeLessThan(300_000);
  });

  it("font sumber adalah TrueType asli (bukan WOFF)", () => {
    for (const f of ["SpaceGrotesk-Regular.ttf", "SpaceGrotesk-Bold.ttf", "IBMPlexMono-Regular.ttf"]) {
      const isi = readFileSync(path.join(process.cwd(), "src", "assets", "fonts", f));
      expect([...isi.subarray(0, 4)]).toEqual([0, 1, 0, 0]);
    }
  });
});

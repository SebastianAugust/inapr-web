// Bahan bersama pembuat PDF (kartu anggota, sertifikat): font tersemat, warna token, bentuk membulat, gradien, QR, dan
// teks berjarak huruf. Memakai pdf-lib (JS murni, tanpa Chromium). Koordinat PDF berpangkal di kiri bawah.
import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import fontkit from "@pdf-lib/fontkit";
import {
  appendBezierCurve,
  clip,
  closePath,
  endPath,
  fill,
  lineTo,
  moveTo,
  PDFDocument,
  PDFName,
  PDFOperator,
  PDFOperatorNames,
  popGraphicsState,
  pushGraphicsState,
  rgb,
  setCharacterSpacing,
  setFillingRgbColor,
  type PDFFont,
  type PDFPage,
  type RGB,
} from "pdf-lib";
import QRCode from "qrcode";

/** Hex token desain (DESIGN-SPEC bagian 1) ke warna pdf-lib. */
export function warna(hex: string): RGB {
  const n = Number.parseInt(hex.slice(1), 16);
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
}

export const WARNA = {
  crimson: warna("#7E2236"),
  crimsonTua: warna("#4A0F20"),
  rose: warna("#FFD1DC"),
  roseMuda: warna("#FFE9EE"),
  tinta: warna("#2A1420"),
  tintaLembut: warna("#5B2A37"),
  teksSekunder: warna("#6B3A47"),
  putih: warna("#FFFFFF"),
  teksTerang: warna("#FFE9EE"),
  teksTerangLembut: warna("#F2C3CE"),
  kertas: warna("#FFFAFA"),
};

// ---------------------------------------------------------------------------------------------------------------
// Font (Space Grotesk + IBM Plex Mono, OFL, di src/assets/fonts; ikut dilacak build lewat outputFileTracingIncludes)
// ---------------------------------------------------------------------------------------------------------------

const BERKAS_FONT = {
  regular: "SpaceGrotesk-Regular.ttf",
  bold: "SpaceGrotesk-Bold.ttf",
  mono: "IBMPlexMono-Regular.ttf",
} as const;

export type NamaFont = keyof typeof BERKAS_FONT;
export type FontDokumen = Record<NamaFont, PDFFont>;

let cacheFont: Promise<Record<NamaFont, Uint8Array>> | undefined;

function bacaFont(): Promise<Record<NamaFont, Uint8Array>> {
  cacheFont ??= (async () => {
    const dir = path.join(process.cwd(), "src", "assets", "fonts");
    const isi = await Promise.all(
      (Object.keys(BERKAS_FONT) as NamaFont[]).map(async (k) => [k, new Uint8Array(await readFile(path.join(dir, BERKAS_FONT[k])))] as const),
    );
    return Object.fromEntries(isi) as Record<NamaFont, Uint8Array>;
  })().catch((e: unknown) => {
    cacheFont = undefined;
    throw e;
  });
  return cacheFont;
}

/**
 * Dokumen baru dengan font tersemat. `subset: true` hanya menyematkan glyph yang dipakai (PDF kecil); glyph tetap
 * tersemat penuh bentuknya, jadi pembaca PDF tidak mengganti font.
 */
export async function dokumenBaru(judul: string): Promise<{ doc: PDFDocument; font: FontDokumen }> {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setTitle(judul, { showInWindowTitleBar: true });
  doc.setAuthor("INAPR");
  doc.setCreator("INAPR");
  doc.setProducer("INAPR");
  doc.setLanguage("id-ID");
  const bytes = await bacaFont();
  const font = Object.fromEntries(
    await Promise.all((Object.keys(bytes) as NamaFont[]).map(async (k) => [k, await doc.embedFont(bytes[k], { subset: true })] as const)),
  ) as FontDokumen;
  return { doc, font };
}

// ---------------------------------------------------------------------------------------------------------------
// Bentuk
// ---------------------------------------------------------------------------------------------------------------

const KAPPA = 0.5522847498;

export type Sudut = { kiriAtas: number; kananAtas: number; kananBawah: number; kiriBawah: number };

export function sudutSama(r: number): Sudut {
  return { kiriAtas: r, kananAtas: r, kananBawah: r, kiriBawah: r };
}

/** Operator lintasan persegi membulat. (x, y) = pojok kiri bawah, gaya PDF. */
export function lintasanPersegi(x: number, y: number, w: number, h: number, r: Sudut): PDFOperator[] {
  const { kiriAtas: ka, kananAtas: kna, kananBawah: knb, kiriBawah: kb } = r;
  const k = KAPPA;
  return [
    moveTo(x + kb, y),
    lineTo(x + w - knb, y),
    appendBezierCurve(x + w - knb + knb * k, y, x + w, y + knb - knb * k, x + w, y + knb),
    lineTo(x + w, y + h - kna),
    appendBezierCurve(x + w, y + h - kna + kna * k, x + w - kna + kna * k, y + h, x + w - kna, y + h),
    lineTo(x + ka, y + h),
    appendBezierCurve(x + ka - ka * k, y + h, x, y + h - ka + ka * k, x, y + h - ka),
    lineTo(x, y + kb),
    appendBezierCurve(x, y + kb - kb * k, x + kb - kb * k, y, x + kb, y),
    closePath(),
  ];
}

/** Isi persegi membulat dengan warna. */
export function isiPersegi(page: PDFPage, x: number, y: number, w: number, h: number, r: Sudut, w_: RGB): void {
  page.pushOperators(pushGraphicsState(), setFillingRgbColor(w_.red, w_.green, w_.blue), ...lintasanPersegi(x, y, w, h, r), fill(), popGraphicsState());
}

/** Lingkaran terisi. */
export function isiLingkaran(page: PDFPage, cx: number, cy: number, r: number, w_: RGB): void {
  isiPersegi(page, cx - r, cy - r, r * 2, r * 2, sudutSama(r), w_);
}

/**
 * Gambar sesuatu yang dipotong mengikuti persegi membulat (mis. foto anggota berbentuk keping). `gambar` dipanggil di
 * antara operator potong dan pemulihan keadaan grafis.
 */
export function denganPotongan(page: PDFPage, x: number, y: number, w: number, h: number, r: Sudut, gambar: () => void): void {
  page.pushOperators(pushGraphicsState(), ...lintasanPersegi(x, y, w, h, r), clip(), endPath());
  gambar();
  page.pushOperators(popGraphicsState());
}

/**
 * Gradien linear (shading tipe 2) yang mengisi seluruh area potongan saat ini, dari titik (x0, y0) warna `dari` ke
 * (x1, y1) warna `ke`. pdf-lib belum punya API gradien, jadi kamus shading dibuat langsung.
 */
export function isiGradien(
  doc: PDFDocument,
  page: PDFPage,
  a: { x0: number; y0: number; x1: number; y1: number; dari: RGB; ke: RGB; potong?: PDFOperator[] },
): void {
  const shading = doc.context.obj({
    ShadingType: 2,
    ColorSpace: "DeviceRGB",
    Coords: [a.x0, a.y0, a.x1, a.y1],
    Function: { FunctionType: 2, Domain: [0, 1], C0: [a.dari.red, a.dari.green, a.dari.blue], C1: [a.ke.red, a.ke.green, a.ke.blue], N: 1 },
    Extend: [true, true],
  });
  const ref = doc.context.register(shading);
  const { Resources } = page.node.normalizedEntries();
  const nama = `Gr${Resources.keys().length}${Math.floor(Math.random() * 1e6)}`;
  const kamus = Resources.lookup(PDFName.of("Shading"));
  if (kamus && "set" in kamus && typeof kamus.set === "function") kamus.set(PDFName.of(nama), ref);
  else Resources.set(PDFName.of("Shading"), doc.context.obj({ [nama]: ref }));
  page.pushOperators(
    pushGraphicsState(),
    ...(a.potong ? [...a.potong, clip(), endPath()] : []),
    PDFOperator.of(PDFOperatorNames.ShadingFill, [PDFName.of(nama)]),
    popGraphicsState(),
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Teks
// ---------------------------------------------------------------------------------------------------------------

/** Lebar teks termasuk jarak antarhuruf. */
export function lebarTeks(font: PDFFont, teks: string, ukuran: number, jarak = 0): number {
  return font.widthOfTextAtSize(teks, ukuran) + Math.max(0, [...teks].length - 1) * jarak;
}

/** Tulis satu baris. `rata` menentukan arti x: kiri = awal, tengah = titik tengah, kanan = ujung. y = garis dasar. */
export function tulis(
  page: PDFPage,
  teks: string,
  a: { x: number; y: number; font: PDFFont; ukuran: number; warna: RGB; rata?: "kiri" | "tengah" | "kanan"; jarak?: number },
): void {
  const jarak = a.jarak ?? 0;
  const lebar = lebarTeks(a.font, teks, a.ukuran, jarak);
  const x = a.rata === "tengah" ? a.x - lebar / 2 : a.rata === "kanan" ? a.x - lebar : a.x;
  if (jarak) page.pushOperators(pushGraphicsState(), setCharacterSpacing(jarak));
  page.drawText(teks, { x, y: a.y, font: a.font, size: a.ukuran, color: a.warna });
  if (jarak) page.pushOperators(popGraphicsState());
}

/** Ukuran huruf terbesar <= `maks` (tidak di bawah `min`) supaya teks muat di `lebarMaks`. */
export function ukuranMuat(font: PDFFont, teks: string, maks: number, min: number, lebarMaks: number): number {
  const w = font.widthOfTextAtSize(teks, maks);
  return w <= lebarMaks ? maks : Math.max(min, (maks * lebarMaks) / w);
}

/** Potong teks dengan "…" bila melebihi lebar. */
export function pangkas(font: PDFFont, teks: string, ukuran: number, lebarMaks: number): string {
  if (font.widthOfTextAtSize(teks, ukuran) <= lebarMaks) return teks;
  let t = teks;
  while (t.length > 1 && font.widthOfTextAtSize(`${t}…`, ukuran) > lebarMaks) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

/** `utuh`: potongan tidak dipatah antarbaris (mis. tanggal "10 Desember 2026"). */
export type Potongan = { teks: string; font: PDFFont; utuh?: boolean };

/**
 * Paragraf rata tengah dari potongan berfont campuran (mis. judul webinar tebal di tengah kalimat), dibungkus per
 * kata pada `lebarMaks`. Mengembalikan garis dasar baris terakhir.
 */
export function paragrafTengah(
  page: PDFPage,
  potongan: Potongan[],
  a: { cx: number; y: number; ukuran: number; jarakBaris: number; lebarMaks: number; warna: RGB; maksBaris?: number },
): number {
  return paragrafPdf(page, potongan, { ...a, x: a.cx, rata: "tengah" });
}

/**
 * Paragraf berfont campuran dibungkus per kata pada `lebarMaks`. `rata` kiri: x = tepi kiri; tengah: x = titik
 * tengah. y = garis dasar baris pertama. Mengembalikan garis dasar baris terakhir.
 */
export function paragrafPdf(
  page: PDFPage,
  potongan: Potongan[],
  a: { x: number; y: number; ukuran: number; jarakBaris: number; lebarMaks: number; warna: RGB; maksBaris?: number; rata: "kiri" | "tengah" },
): number {
  type Kata = { teks: string; font: PDFFont };
  const kata: Kata[] = potongan.flatMap((p) =>
    p.utuh
      ? [{ teks: p.teks.trim().replace(/\s+/g, " "), font: p.font }]
      : p.teks
          .split(/\s+/)
          .filter(Boolean)
          .map((t) => ({ teks: t, font: p.font })),
  );
  const spasi = (f: PDFFont) => f.widthOfTextAtSize(" ", a.ukuran);
  const baris: Kata[][] = [[]];
  let lebar = 0;
  for (const k of kata) {
    const w = k.font.widthOfTextAtSize(k.teks, a.ukuran);
    const cur = baris[baris.length - 1]!;
    const tambah = cur.length ? spasi(k.font) + w : w;
    if (cur.length && lebar + tambah > a.lebarMaks) {
      baris.push([k]);
      lebar = w;
    } else {
      cur.push(k);
      lebar += tambah;
    }
  }
  const tampil = a.maksBaris ? baris.slice(0, a.maksBaris) : baris;
  let y = a.y;
  tampil.forEach((b, i) => {
    const total = b.reduce((s, k, j) => s + k.font.widthOfTextAtSize(k.teks, a.ukuran) + (j ? spasi(k.font) : 0), 0);
    let x = a.rata === "tengah" ? a.x - total / 2 : a.x;
    b.forEach((k, j) => {
      if (j) x += spasi(k.font);
      page.drawText(k.teks, { x, y, font: k.font, size: a.ukuran, color: a.warna });
      x += k.font.widthOfTextAtSize(k.teks, a.ukuran);
    });
    if (i < tampil.length - 1) y -= a.jarakBaris;
  });
  return y;
}

// ---------------------------------------------------------------------------------------------------------------
// QR
// ---------------------------------------------------------------------------------------------------------------

/**
 * Kode QR vektor (persegi per modul, tajam di ukuran apa pun). (x, y) = pojok kiri bawah area `sisi` x `sisi`;
 * zona tenang 2 modul sudah termasuk. Koreksi galat M (tahan sekitar 15% kerusakan).
 */
export function gambarQr(page: PDFPage, teks: string, a: { x: number; y: number; sisi: number; warna: RGB }): void {
  const qr = QRCode.create(teks, { errorCorrectionLevel: "M" });
  const n = qr.modules.size;
  const tenang = 2;
  const m = a.sisi / (n + tenang * 2);
  const ops: PDFOperator[] = [pushGraphicsState(), setFillingRgbColor(a.warna.red, a.warna.green, a.warna.blue)];
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      if (!qr.modules.get(r, c)) continue;
      // Sedikit lebih besar (0,02 modul) supaya tidak ada garis tipis di antara modul saat dirender.
      const x = a.x + (c + tenang) * m;
      const y = a.y + a.sisi - (r + tenang + 1) * m;
      ops.push(moveTo(x, y), lineTo(x + m + 0.02, y), lineTo(x + m + 0.02, y + m + 0.02), lineTo(x, y + m + 0.02), closePath());
    }
  }
  ops.push(fill(), popGraphicsState());
  page.pushOperators(...ops);
}

/** Gambar dari bytes (JPG atau PNG) dikenali dari magic bytes. Null bila jenis lain atau rusak. */
export async function sematkanGambar(doc: PDFDocument, isi: Uint8Array) {
  try {
    if (isi[0] === 0xff && isi[1] === 0xd8) return await doc.embedJpg(isi);
    if (isi[0] === 0x89 && isi[1] === 0x50 && isi[2] === 0x4e && isi[3] === 0x47) return await doc.embedPng(isi);
  } catch {
    return null;
  }
  return null;
}

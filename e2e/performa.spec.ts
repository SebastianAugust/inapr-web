// Performa dasar halaman publik (build produksi): anggaran JavaScript yang diunduh, gambar konten lewat
// next/image (/_next/image, berukuran sesuai lebar), dan font tanpa menghalangi render (font-display: swap).
import { expect, test } from "@playwright/test";
import { buka } from "./halaman";

/** Anggaran JS terkompresi per halaman publik. Naikkan dengan sadar bila memang menambah interaksi klien. */
const ANGGARAN_JS_KB = 260;
const HALAMAN = ["/", "/tentang", "/kegiatan", "/anggota", "/berita", "/publikasi", "/kontak", "/daftar", "/sertifikat/klaim"];

for (const path of HALAMAN) {
  test(`anggaran JS ${path}`, async ({ page }) => {
    await buka(page, path);
    const js = await page.evaluate(() =>
      performance
        .getEntriesByType("resource")
        .filter((e): e is PerformanceResourceTiming => e instanceof PerformanceResourceTiming && e.initiatorType === "script")
        .reduce((n, e) => n + (e.transferSize || e.encodedBodySize), 0),
    );
    const kb = Math.round(js / 1024);
    test.info().annotations.push({ type: "js", description: `${path}: ${kb} KB` });
    console.log(`JS ${path}: ${kb} KB`);
    expect(kb, `JS ${path} = ${kb} KB`).toBeLessThanOrEqual(ANGGARAN_JS_KB);
  });
}

test("gambar memakai next/image dan font tidak menghalangi render", async ({ page }) => {
  await buka(page, "/");
  const gambar = await page.locator("main img").evaluateAll((els) =>
    els.map((e) => ({ src: (e as HTMLImageElement).currentSrc || (e as HTMLImageElement).src, alt: e.getAttribute("alt") })),
  );
  for (const g of gambar) {
    expect(g.alt, `alt ${g.src}`).not.toBeNull();
    if (!g.src.startsWith("data:")) expect(g.src, "gambar konten lewat /_next/image").toContain("/_next/image");
  }
  const tampil = await page.evaluate(() => {
    const hasil: string[] = [];
    for (const s of document.styleSheets) {
      try {
        // Hanya font yang diunduh (url()); @font-face cadangan next/font memakai local() tanpa font-display.
        for (const r of s.cssRules) {
          if (r instanceof CSSFontFaceRule && r.style.getPropertyValue("src").includes("url(")) hasil.push(r.style.getPropertyValue("font-display"));
        }
      } catch {
        /* lembar gaya lintas asal: tidak ada */
      }
    }
    return hasil;
  });
  expect(tampil.length).toBeGreaterThan(0);
  expect(tampil.filter((d) => d !== "swap"), "font-display selain swap").toEqual([]);
  // HTML dari server: tidak ada <script src> sinkron di <head> yang menahan render (skrip yang disisipkan pemuat
  // chunk saat runtime tidak menahan render, jadi diperiksa dari respons, bukan dari DOM).
  const html = await (await page.request.get("/")).text();
  const kepala = html.split("</head>")[0] ?? "";
  const sinkron = [...kepala.matchAll(/<script\b[^>]*\bsrc=[^>]*>/g)].map((m) => m[0]).filter((t) => !/\b(async|defer|noModule)\b|type="module"/.test(t));
  expect(sinkron).toEqual([]);
});

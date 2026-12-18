// Layar pemuat ("Memuat…", fallback <Suspense>) tidak boleh membuat halaman publik macet.
// Isi halaman dialirkan (streaming) dan dipasang ke tempat pemuat oleh skrip inline React. Bila skrip itu tidak
// berjalan (JS mati, skrip inline macet, tab latar tanpa requestAnimationFrame), pemuat harus hilang dan isi harus
// terbaca lewat CSS cadangan (src/app/globals.css, "cadangan tanpa JS"). Tes ini berjalan pada build produksi
// (next start) dengan header yang sama seperti di Vercel (CSP dari next.config.ts).
import { expect, test, type Page } from "@playwright/test";

/** Pemuat yang masih terlihat (CSS cadangan menyembunyikannya, elemennya bisa tetap ada di DOM). */
const PEMUAT = '[role="status"][aria-busy="true"]:visible';
/** Batas CSS cadangan 3 dtk + selisih; jauh di bawah batas waktu expect default. */
const BATAS_CADANGAN = 12_000;

/** Kumpulkan galat console, galat halaman, dan pelanggaran CSP (dibaca lewat event `securitypolicyviolation`). */
function pantauGalat(page: Page): string[] {
  const galat: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") galat.push(`console.error: ${m.text()}`);
    if (m.text().startsWith("PELANGGARAN-CSP")) galat.push(m.text());
  });
  page.on("pageerror", (e) => galat.push(`pageerror: ${e.message}`));
  page.on("requestfailed", (r) => galat.push(`requestfailed: ${r.url()} ${r.failure()?.errorText ?? ""}`));
  return galat;
}

async function pasangPemantauCsp(page: Page) {
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) => {
      console.log(`PELANGGARAN-CSP ${e.violatedDirective} ${e.blockedURI} ${e.sample}`);
    });
  });
}

/** Teks isi harus terbaca, bukan hanya "terlihat": warna teks vs warna latar efektif (gradien dihitung dari titik tengah) minimal 4,5:1. */
async function periksaKontras(page: Page) {
  const rasio = await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>('section[aria-label="Tentang INAPR"] p.max-w-\\[730px\\]') ?? document.querySelector<HTMLElement>('section[aria-label="Tentang INAPR"] p + div p');
    if (!el) return -1;
    const kanvas = document.createElement("canvas").getContext("2d")!;
    const rgb = (c: string): [number, number, number] => {
      kanvas.clearRect(0, 0, 1, 1);
      kanvas.fillStyle = "#000";
      kanvas.fillStyle = c;
      kanvas.fillRect(0, 0, 1, 1);
      const d = kanvas.getImageData(0, 0, 1, 1).data;
      return [d[0], d[1], d[2]];
    };
    const lum = ([r, g, b]: number[]) => {
      const f = (v: number) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    // Latar efektif = warna latar tertua yang bukan transparan; gradien: pakai warna gelap dari latar yang dihitung browser.
    let latar: [number, number, number] | null = null;
    for (let n: Element | null = el; n; n = n.parentElement) {
      const gaya = getComputedStyle(n);
      if (gaya.backgroundImage !== "none") {
        const warna = gaya.backgroundImage.match(/rgba?\([^)]*\)/g) ?? [];
        // Terang-terburuk: warna gradien paling terang menentukan kontras terendah.
        latar = warna.map(rgb).sort((a, b) => lum(b) - lum(a))[0] ?? null;
        break;
      }
      const bg = rgb(gaya.backgroundColor);
      if (gaya.backgroundColor !== "rgba(0, 0, 0, 0)") { latar = bg; break; }
    }
    if (!latar) latar = rgb(getComputedStyle(document.body).backgroundColor);
    const teks = rgb(getComputedStyle(el).color);
    const [a, b] = [lum(teks), lum(latar)].sort((x, y) => y - x);
    return (a + 0.05) / (b + 0.05);
  });
  expect(rasio, "kontras teks isi beranda (AA = 4,5)").toBeGreaterThanOrEqual(4.5);
}

async function periksaBerandaTerbaca(page: Page) {
  await expect(page.locator(PEMUAT), "pemuat harus hilang").toHaveCount(0, { timeout: BATAS_CADANGAN });
  await expect(page.getByRole("heading", { level: 1, name: /Komunitas\s+pengenalan pola\s+Indonesia\./ })).toBeVisible();
  const hero = page.getByRole("region", { name: "Sorotan" });
  await expect(hero.getByRole("link", { name: "Daftar jadi anggota" })).toBeVisible();
  await expect(hero.getByRole("link", { name: "Lihat direktori" })).toBeVisible();
  // Isi yang dialirkan (di dalam <Suspense>) ikut terbaca, bukan hanya hero.
  const tentang = page.getByRole("region", { name: "Tentang INAPR" });
  await expect(tentang, "bagian Tentang INAPR").toBeVisible({ timeout: BATAS_CADANGAN });
  await expect(tentang).toContainText("INAPR adalah");
  await periksaKontras(page);
}

test("beranda selesai memuat: pemuat hilang, h1 dan tombol terlihat, tanpa galat console atau pelanggaran CSP", async ({ page }) => {
  const galat = pantauGalat(page);
  await pasangPemantauCsp(page);
  const respons = await page.goto("/", { waitUntil: "load" });
  expect(respons?.headers()["content-security-policy"], "header CSP ada").toContain("script-src");
  await periksaBerandaTerbaca(page);
  // Pemuat hilang karena skrip React (cepat), bukan karena batas CSS cadangan.
  await page.waitForLoadState("networkidle");
  expect(galat, galat.join("\n")).toEqual([]);
});

test("beranda tetap terbaca penuh dengan JavaScript dimatikan", async ({ browser }) => {
  const konteks = await browser.newContext({ javaScriptEnabled: false, locale: "id-ID", viewport: { width: 1440, height: 900 } });
  const page = await konteks.newPage();
  await page.goto("/", { waitUntil: "load" });
  await periksaBerandaTerbaca(page);
  await konteks.close();
});

test("beranda tetap terbaca bila skrip penukar React macet (requestAnimationFrame tidak berjalan)", async ({ browser }) => {
  const konteks = await browser.newContext({ locale: "id-ID", viewport: { width: 1440, height: 900 } });
  const page = await konteks.newPage();
  await page.addInitScript(() => {
    window.requestAnimationFrame = () => 0;
  });
  await page.goto("/", { waitUntil: "load" });
  await periksaBerandaTerbaca(page);
  await konteks.close();
});

test("halaman publik lain (kegiatan, berita, anggota) juga tidak macet tanpa JavaScript", async ({ browser }) => {
  const konteks = await browser.newContext({ javaScriptEnabled: false, locale: "id-ID", viewport: { width: 1440, height: 900 } });
  const page = await konteks.newPage();
  for (const path of ["/kegiatan", "/berita", "/anggota"]) {
    await page.goto(path, { waitUntil: "load" });
    await expect(page.locator(PEMUAT), `${path}: pemuat harus hilang`).toHaveCount(0, { timeout: BATAS_CADANGAN });
    await expect(page.getByRole("heading", { level: 1 }).first(), `${path}: h1`).toBeVisible();
    await expect(page.locator("main"), `${path}: isi`).not.toBeEmpty();
  }
  await konteks.close();
});

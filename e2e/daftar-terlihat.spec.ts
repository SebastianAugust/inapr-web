// /daftar: formulir TIDAK boleh bergantung pada JS atau animasi agar terlihat. Keadaan dasar (JS mati, sebelum hidrasi,
// reduced-motion) menampilkan judul dan langkah pertama penuh. Alur daftar normal diuji di alur.spec.ts.
import { expect, test, type Page } from "@playwright/test";

const DESKTOP = { width: 1440, height: 900 };

/** Tumpukan langkah dan semua leluhurnya tidak boleh transparan atau tersembunyi. */
async function tumpukanTerlihatPenuh(page: Page) {
  const tumpukan = page.locator("ol[aria-label='Langkah pendaftaran']");
  await expect(tumpukan).toBeVisible();
  const opasitasEfektif = await tumpukan.evaluate((el) => {
    let o = 1;
    for (let n: Element | null = el; n; n = n.parentElement) o *= Number(getComputedStyle(n).opacity);
    return o;
  });
  expect(opasitasEfektif, "opasitas efektif tumpukan langkah").toBe(1);
}

async function langkahPertamaTerbaca(page: Page) {
  await expect(page.getByRole("heading", { level: 1, name: "Daftar jadi anggota" })).toBeVisible();
  await tumpukanTerlihatPenuh(page);
  await expect(page.getByLabel("Email")).toBeVisible();
  await expect(page.getByLabel("Nama lengkap")).toBeVisible();
  await expect(page.getByLabel("Asal institusi")).toBeVisible();
  await expect(page.getByRole("button", { name: "Lanjut ke profil" })).toBeVisible();
}

test.describe("/daftar tanpa JavaScript", () => {
  test("judul dan langkah pertama formulir terbaca penuh", async ({ browser }) => {
    const konteks = await browser.newContext({ javaScriptEnabled: false, viewport: DESKTOP, locale: "id-ID" });
    const page = await konteks.newPage();
    await page.goto("/daftar", { waitUntil: "load" });
    // Isi dialirkan lewat Suspense; tanpa JS cadangan CSS menampilkannya (maks. 3 dtk), pemuat lalu hilang.
    await expect(page.locator('[role="status"][aria-busy="true"]:visible')).toHaveCount(0, { timeout: 12_000 });
    await langkahPertamaTerbaca(page);
    // Belum ada hidrasi, jadi penanda "dimuat" tidak pernah menjadi "ya" (tetapi isi tetap terlihat).
    await expect(page.locator("ol[aria-label='Langkah pendaftaran']")).toHaveAttribute("data-dimuat", "belum");
    await konteks.close();
  });
});

test.describe("/daftar dengan prefers-reduced-motion: reduce", () => {
  test("formulir terlihat penuh dan tidak ada animasi berjalan", async ({ browser }) => {
    const konteks = await browser.newContext({ reducedMotion: "reduce", viewport: DESKTOP, locale: "id-ID" });
    const page = await konteks.newPage();
    await page.goto("/daftar", { waitUntil: "load" });
    await expect(page.locator("ol[aria-label='Langkah pendaftaran']")).toHaveAttribute("data-dimuat", "ya");
    await langkahPertamaTerbaca(page);
    const berjalan = await page.evaluate(() =>
      document
        .getAnimations()
        .filter((a) => a.playState === "running")
        .map((a) => (a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty ?? "?"),
    );
    expect(berjalan, "animasi berjalan").toEqual([]);
    await konteks.close();
  });
});

test.describe("/daftar dengan JS", () => {
  test("terlihat penuh sejak HTML pertama (sebelum hidrasi) dan tetap setelahnya", async ({ browser }) => {
    const konteks = await browser.newContext({ viewport: DESKTOP, locale: "id-ID" });
    // Tahan skrip aplikasi supaya hidrasi tidak pernah terjadi: formulir harus sudah terbaca dari HTML server saja.
    await konteks.route(/\/_next\/static\/.*\.js(\?.*)?$/, (r) => r.abort());
    const page = await konteks.newPage();
    await page.goto("/daftar", { waitUntil: "load" });
    await expect(page.locator('[role="status"][aria-busy="true"]:visible')).toHaveCount(0, { timeout: 12_000 });
    await langkahPertamaTerbaca(page);
    await konteks.close();

    const normal = await browser.newContext({ viewport: DESKTOP, locale: "id-ID" });
    const p2 = await normal.newPage();
    await p2.goto("/daftar", { waitUntil: "load" });
    await expect(p2.locator("ol[aria-label='Langkah pendaftaran']")).toHaveAttribute("data-dimuat", "ya");
    await langkahPertamaTerbaca(p2);
    await normal.close();
  });
});

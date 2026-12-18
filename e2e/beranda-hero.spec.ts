// Hero beranda (P3): elemen TIDAK boleh bergantung pada animasi masuk untuk terlihat. Keadaan dasar (animasi mati,
// prefers-reduced-motion) harus sudah terlihat penuh: judul h1, kedua tombol, kartu acara, dan peta.
import { expect, test, type Locator, type Page } from "@playwright/test";

/** Opacity efektif elemen: hasil kali opacity dirinya dan semua leluhur. */
async function opacityEfektif(el: Locator): Promise<number> {
  return el.evaluate((node) => {
    let o = 1;
    for (let n: Element | null = node; n; n = n.parentElement) o *= Number(getComputedStyle(n).opacity);
    return o;
  });
}

async function periksaHero(page: Page) {
  const hero = page.getByRole("region", { name: "Sorotan" });
  const unsur: Record<string, Locator> = {
    "label": hero.getByText("Anggota IAPR sejak 2018"),
    "judul h1": page.getByRole("heading", { level: 1, name: /Komunitas\s+pengenalan pola\s+Indonesia\./ }),
    "paragraf": hero.getByText(/Wadah dosen, peneliti, praktisi, dan mahasiswa/),
    "tombol daftar": hero.getByRole("link", { name: "Daftar jadi anggota" }),
    "tombol direktori": hero.getByRole("link", { name: "Lihat direktori" }),
    "kartu acara": hero.locator("[data-kartu-hero]"),
    "peta": hero.locator('svg[data-peta="hero"]'),
  };
  for (const [nama, el] of Object.entries(unsur)) {
    await expect(el, nama).toBeVisible();
    expect(await opacityEfektif(el), `${nama}: opacity efektif`).toBe(1);
  }
  await expect(unsur["kartu acara"].getByRole("link", { name: /Lihat detail/ })).toBeVisible();
  // Peta berwarna rose bergradasi, bukan siluet gelap polos: ada gradien dan garis sambungan.
  await expect(unsur["peta"].locator("linearGradient")).toHaveCount(1);
  await expect(unsur["peta"].locator('path[fill="none"]')).toHaveCount(1);
}

test("hero terlihat penuh dengan prefers-reduced-motion", async ({ browser }) => {
  const konteks = await browser.newContext({ reducedMotion: "reduce", viewport: { width: 1440, height: 900 }, locale: "id-ID" });
  const page = await konteks.newPage();
  await page.goto("/", { waitUntil: "load" });
  await periksaHero(page);
  await konteks.close();
});

test("hero terlihat penuh ketika semua animasi dimatikan paksa", async ({ browser }) => {
  const konteks = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "id-ID" });
  const page = await konteks.newPage();
  await page.addInitScript(() => {
    const gaya = document.createElement("style");
    gaya.textContent = "*,*::before,*::after{animation:none!important;transition:none!important}";
    document.addEventListener("DOMContentLoaded", () => document.head.appendChild(gaya));
  });
  await page.goto("/", { waitUntil: "load" });
  await periksaHero(page);
  await konteks.close();
});

test("hero terlihat penuh setelah animasi masuk selesai (gerak normal)", async ({ browser }) => {
  const konteks = await browser.newContext({ viewport: { width: 1440, height: 900 }, locale: "id-ID" });
  const page = await konteks.newPage();
  await page.goto("/", { waitUntil: "load" });
  await page.waitForFunction(() => document.getAnimations().every((a) => a.effect?.getTiming().iterations === Infinity || a.playState === "finished"));
  await periksaHero(page);
  await konteks.close();
});

test("hero mobile (390): label, judul, tombol daftar, peta, lalu kartu acara", async ({ browser }) => {
  const konteks = await browser.newContext({ reducedMotion: "reduce", viewport: { width: 390, height: 844 }, locale: "id-ID" });
  const page = await konteks.newPage();
  await page.goto("/", { waitUntil: "load" });
  const hero = page.getByRole("region", { name: "Sorotan" });
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(hero.getByRole("link", { name: "Daftar jadi anggota" })).toBeVisible();
  const yPeta = (await hero.locator('svg[data-peta="hero"]').boundingBox())?.y ?? 0;
  const yKartu = (await hero.locator("[data-kartu-hero]").boundingBox())?.y ?? 0;
  const yTombol = (await hero.getByRole("link", { name: "Daftar jadi anggota" }).boundingBox())?.y ?? 0;
  expect(yTombol).toBeLessThan(yPeta);
  expect(yPeta).toBeLessThan(yKartu);
  const luber = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(luber).toBeLessThanOrEqual(0);
  await konteks.close();
});

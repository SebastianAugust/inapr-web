// Pemeriksaan otomatis axe (WCAG 2.0/2.1/2.2 A dan AA) di halaman utama publik, anggota, dan admin, lebar desktop
// dan mobile. Pemeriksaan manual (urutan fokus, pembaca layar) tetap perlu; lihat docs/log/SISA-PEKERJAAN.md.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext } from "@playwright/test";
import { buka, daftarHalaman, emailAnggotaContoh, konteksArea, type Halaman } from "./halaman";

const TAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];
const LEBAR = [
  { nama: "desktop", width: 1440, height: 900 },
  { nama: "mobile", width: 390, height: 844 },
];

let halaman: Halaman[] = [];
let konteks: Record<Halaman["area"], BrowserContext>;

test.beforeAll(async ({ browser }) => {
  halaman = await daftarHalaman();
  konteks = await konteksArea(browser, await emailAnggotaContoh());
});

test.afterAll(async () => {
  await Promise.all(Object.values(konteks ?? {}).map((k) => k.close()));
});

for (const l of LEBAR) {
  test(`axe tanpa pelanggaran (${l.nama})`, async () => {
    test.setTimeout(10 * 60_000);
    const temuan: string[] = [];
    for (const h of halaman) {
      const page = await konteks[h.area].newPage();
      await page.setViewportSize({ width: l.width, height: l.height });
      await buka(page, h.path);
      const hasil = await new AxeBuilder({ page }).withTags(TAG).analyze();
      for (const v of hasil.violations) {
        temuan.push(`${h.nama} (${h.path}): ${v.impact} ${v.id} -> ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
      }
      await page.close();
    }
    expect(temuan, temuan.join("\n")).toEqual([]);
  });
}

test("landmark dan judul ada di setiap halaman", async () => {
  test.setTimeout(5 * 60_000);
  const temuan: string[] = [];
  for (const h of halaman) {
    const page = await konteks[h.area].newPage();
    await buka(page, h.path);
    const main = await page.locator("main").count();
    const h1 = await page.locator("h1").count();
    const lang = await page.locator("html").getAttribute("lang");
    if (main !== 1) temuan.push(`${h.nama}: ${main} <main>`);
    if (h1 !== 1) temuan.push(`${h.nama}: ${h1} <h1>`);
    if (lang !== "id") temuan.push(`${h.nama}: lang=${lang}`);
    await page.close();
  }
  expect(temuan, temuan.join("\n")).toEqual([]);
});

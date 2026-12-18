// Responsif (K1, K2): di lebar 390 dan 768 tidak ada luapan horizontal dan semua target sentuh minimal 44px.
import { expect, test, type BrowserContext } from "@playwright/test";
import { masalahTataLetak } from "./bantu";
import { buka, daftarHalaman, emailAnggotaContoh, konteksArea, type Halaman } from "./halaman";

const LEBAR = [
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
];

let halaman: Halaman[] = [];
let konteks: Record<Halaman["area"], BrowserContext>;

test.beforeAll(async ({ browser }) => {
  halaman = await daftarHalaman();
  konteks = await konteksArea(browser, await emailAnggotaContoh(1));
});

test.afterAll(async () => {
  await Promise.all(Object.values(konteks ?? {}).map((k) => k.close()));
});

for (const l of LEBAR) {
  test(`tanpa luapan dan target sentuh >= 44px (${l.width}px)`, async () => {
    test.setTimeout(10 * 60_000);
    const temuan: string[] = [];
    for (const h of halaman) {
      const page = await konteks[h.area].newPage();
      await page.setViewportSize(l);
      await buka(page, h.path);
      const m = await masalahTataLetak(page);
      if (m.luber > 0) temuan.push(`${h.nama} (${h.path}): luber ${m.luber}px`);
      for (const k of m.kecil) temuan.push(`${h.nama} (${h.path}): target kecil ${k}`);
      await page.close();
    }
    expect(temuan, temuan.join("\n")).toEqual([]);
  });
}

test("menu mobile terbuka, bisa ditutup dengan Escape, dan fokus kembali ke tombol", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await buka(page, "/");
  const tombol = page.getByRole("button", { name: /menu/i }).first();
  await tombol.click();
  const nav = page.getByRole("navigation", { name: /menu/i }).last();
  await expect(nav.getByRole("link", { name: "Kegiatan" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Masuk anggota" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(nav.getByRole("link", { name: "Kegiatan" })).toBeHidden();
  await expect(tombol).toBeFocused();
});

test("tabel admin bisa digulir mendatar di layar sempit tanpa meluapkan halaman", async ({ browser }) => {
  const k = await konteksArea(browser);
  const page = await k.admin.newPage();
  await page.setViewportSize({ width: 390, height: 844 });
  await buka(page, "/admin/anggota");
  const wadah = page.locator(".gulir-x").first();
  if (await wadah.count()) {
    await expect(wadah).toHaveAttribute("tabindex", "0");
  }
  expect((await masalahTataLetak(page)).luber).toBeLessThanOrEqual(0);
  await Promise.all(Object.values(k).map((x) => x.close()));
});

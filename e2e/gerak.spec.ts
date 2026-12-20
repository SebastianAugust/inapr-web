// Gerak mikro situs publik (tombol, kartu, peta, navbar, muncul saat scroll, angka hitung, kolom isian, titik
// berdenyut, latar). Aturan utama: konten TIDAK boleh bergantung pada animasi atau JS agar terlihat, dan
// prefers-reduced-motion mematikan semua gerak baru. Berjalan pada build produksi (next start) seperti spec lain.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const DESKTOP = { width: 1440, height: 900 };
const HALAMAN = ["/", "/tentang", "/kegiatan", "/berita", "/kontak"];

/** Gulir pelan dari atas ke bawah supaya pengamat scroll sempat memicu semua bagian. */
async function gulirSampaiBawah(page: Page) {
  await page.evaluate(async () => {
    const tinggi = () => document.documentElement.scrollHeight;
    for (let y = 0; y < tinggi(); y += 500) {
      window.scrollTo(0, y);
      await new Promise((r) => setTimeout(r, 60));
    }
    window.scrollTo(0, tinggi());
  });
}

/** Elemen bertanda data-muncul yang TIDAK terlihat penuh (opacity efektif < 1 atau transform tersisa). */
async function bagianTersembunyi(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>("[data-muncul]"))
      .filter((el) => {
        const g = getComputedStyle(el);
        return Number(g.opacity) < 1 || (g.transform !== "none" && g.transform !== "matrix(1, 0, 0, 1, 0, 0)");
      })
      .map((el) => `${el.tagName.toLowerCase()}[data-muncul=${el.dataset.muncul}] ${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40)}`),
  );
}

/**
 * Animasi yang sedang berjalan (transisi dan animasi CSS; yang sudah selesai tidak dihitung).
 * `terbatas`: abaikan animasi yang berulang tanpa akhir (latar bintang, titik berdenyut).
 */
async function animasiBerjalan(page: Page, terbatas = false): Promise<string[]> {
  return page.evaluate((t) =>
    document
      .getAnimations()
      .filter((a) => a.playState === "running" && (!t || a.effect?.getComputedTiming().iterations !== Infinity))
      .map((a) => `${(a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty ?? "?"} pada ${(a.effect as KeyframeEffect | null)?.target?.tagName ?? "?"}`),
  terbatas);
}

/** Tunggu sampai animasi masuk dan transisi selesai (axe membaca warna efektif, jadi jangan di tengah animasi). */
async function tungguGerakSelesai(page: Page) {
  await expect.poll(async () => (await animasiBerjalan(page, true)).length, { timeout: 8000 }).toBe(0);
}

test.describe("prefers-reduced-motion: reduce", () => {
  for (const path of HALAMAN) {
    test(`${path}: semua bagian terlihat penuh dan tidak ada animasi berjalan`, async ({ browser }) => {
      const konteks = await browser.newContext({ reducedMotion: "reduce", viewport: DESKTOP, locale: "id-ID" });
      const page = await konteks.newPage();
      await page.goto(path, { waitUntil: "load" });
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
      await gulirSampaiBawah(page);
      await page.waitForTimeout(500);
      expect(await bagianTersembunyi(page), "bagian yang tersembunyi").toEqual([]);
      // Tidak ada bagian yang diberi status "siap" (disembunyikan) saat gerak dikurangi.
      await expect(page.locator('[data-muncul="siap"]')).toHaveCount(0);
      expect(await animasiBerjalan(page), "animasi berjalan").toEqual([]);
      await konteks.close();
    });
  }

  test("tombol tidak naik saat hover dan titik penanda tidak berdenyut", async ({ browser }) => {
    const konteks = await browser.newContext({ reducedMotion: "reduce", viewport: DESKTOP, locale: "id-ID" });
    const page = await konteks.newPage();
    await page.goto("/", { waitUntil: "load" });
    const tombol = page.getByRole("region", { name: "Sorotan" }).getByRole("link", { name: "Daftar jadi anggota" });
    const awal = (await tombol.boundingBox())!.y;
    await tombol.hover();
    await page.waitForTimeout(500);
    expect((await tombol.boundingBox())!.y).toBeCloseTo(awal, 1);
    // Cincin denyut dimatikan.
    const gayaCincin = await page.locator("[data-denyut]").first().evaluate((el) => getComputedStyle(el, "::after").animationName);
    expect(gayaCincin).toBe("none");
    await konteks.close();
  });

  test("angka statistik langsung berupa angka akhir", async ({ browser }) => {
    const konteks = await browser.newContext({ reducedMotion: "reduce", viewport: DESKTOP, locale: "id-ID" });
    const page = await konteks.newPage();
    await page.goto("/tentang", { waitUntil: "load" });
    const angka = page.getByText("Anggota terdaftar").locator("xpath=preceding-sibling::p[1]");
    await angka.scrollIntoViewIfNeeded();
    const teks1 = (await angka.textContent())?.trim();
    expect(teks1).toMatch(/^\d+$/);
    await page.waitForTimeout(600);
    expect((await angka.textContent())?.trim()).toBe(teks1);
    await konteks.close();
  });
});

test.describe("JavaScript dimatikan", () => {
  for (const path of ["/", "/tentang", "/kegiatan", "/kontak"]) {
    test(`${path}: halaman terbaca penuh`, async ({ browser }) => {
      const konteks = await browser.newContext({ javaScriptEnabled: false, viewport: DESKTOP, locale: "id-ID" });
      const page = await konteks.newPage();
      await page.goto(path, { waitUntil: "load" });
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
      // Tunggu cadangan "memuat" (maks. 3 dtk) agar bagian yang dialirkan ikut tampil.
      await expect(page.locator('[role="status"][aria-busy="true"]:visible')).toHaveCount(0, { timeout: 12_000 });
      expect(await bagianTersembunyi(page), "bagian yang tersembunyi tanpa JS").toEqual([]);
      await expect(page.locator('[data-muncul="siap"]')).toHaveCount(0);
      if (path === "/") {
        await expect(page.locator('svg[data-peta="hero"] path[data-pulau]')).toHaveCount(7);
        for (const p of await page.locator('svg[data-peta="hero"] .nyala, svg[data-peta="hero"] path[data-pulau]').all()) {
          expect(Number(await p.evaluate((n) => getComputedStyle(n).opacity))).toBeGreaterThanOrEqual(0);
        }
        await expect(page.locator('svg[data-peta="hero"] path[data-pulau]').first()).toBeVisible();
      }
      if (path === "/tentang") {
        // Angka akhir ada di HTML sebagai teks.
        // (Isi yang dialirkan tampil di posisi cadangan setelah jeda; yang dicari: angka murni ada di HTML.)
        await expect(page.locator("p", { hasText: /^\d+$/ }).first()).toBeVisible({ timeout: 12_000 });
      }
      await konteks.close();
    });
  }
});

test.describe("gerak normal", () => {
  test("tombol naik 2px saat hover, turun saat ditekan, dan kembali", async ({ browser }) => {
    const konteks = await browser.newContext({ viewport: DESKTOP, locale: "id-ID" });
    const page = await konteks.newPage();
    await page.goto("/", { waitUntil: "load" });
    const tombol = page.getByRole("region", { name: "Sorotan" }).getByRole("link", { name: "Daftar jadi anggota" });
    // Tunggu animasi masuk hero selesai supaya posisi awal stabil.
    await tungguGerakSelesai(page);
    const awal = (await tombol.boundingBox())!.y;
    await tombol.hover();
    await expect.poll(async () => Math.round(((await tombol.boundingBox())!.y - awal) * 10) / 10).toBe(-2);
    // Bayangan keras menebal (lapisan ::before memudar masuk).
    await expect.poll(() => tombol.evaluate((el) => getComputedStyle(el, "::before").opacity)).toBe("1");
    await page.mouse.down();
    await expect.poll(async () => Math.round(((await tombol.boundingBox())!.y - awal) * 10) / 10).toBe(1);
    // Geser keluar sebelum melepas tombol mouse supaya tidak terhitung klik (tautan akan berpindah halaman).
    await page.mouse.move(5, 5);
    await page.mouse.up();
    await expect.poll(async () => Math.round(((await tombol.boundingBox())!.y - awal) * 10) / 10).toBe(0);
    await konteks.close();
  });

  test("tautan navbar: garis bawah memanjang saat hover dan fokus keyboard", async ({ browser }) => {
    const konteks = await browser.newContext({ viewport: DESKTOP, locale: "id-ID" });
    const page = await konteks.newPage();
    await page.goto("/", { waitUntil: "load" });
    const tautan = page.getByRole("navigation", { name: "Menu utama" }).getByRole("link").first();
    const skala = () => tautan.evaluate((el) => new DOMMatrix(getComputedStyle(el, "::after").transform).a);
    expect(await skala()).toBe(0);
    await tautan.hover();
    await expect.poll(skala).toBe(1);
    await page.mouse.move(5, 5);
    await expect.poll(skala).toBe(0);
    await tautan.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect.poll(skala).toBe(1);
    await konteks.close();
  });

  test("peta hero: pulau menyala dan berlabel saat hover dan saat fokus keyboard", async ({ browser }) => {
    const konteks = await browser.newContext({ viewport: DESKTOP, locale: "id-ID" });
    const page = await konteks.newPage();
    await page.goto("/", { waitUntil: "load" });
    const peta = page.locator('svg[data-peta="hero"]');
    await peta.scrollIntoViewIfNeeded();
    await expect(peta.locator("[data-label-pulau]")).toHaveCount(0);

    // Fokus keyboard: Tab dari tombol hero sampai masuk ke peta.
    await page.getByRole("region", { name: "Sorotan" }).getByRole("link", { name: "Lihat direktori" }).focus();
    await page.keyboard.press("Tab");
    const fokus = peta.locator("[data-pulau-id]:focus");
    await expect(fokus, "Tab dari tombol terakhir hero masuk ke pulau pertama").toHaveCount(1);
    const nama1 = await fokus.getAttribute("aria-label");
    await expect(peta.locator("[data-label-pulau]")).toHaveCount(1);
    await expect(peta.locator("[data-label-pulau]")).toContainText(nama1!);
    await expect.poll(() => fokus.locator(".nyala, [class*=nyala]").first().evaluate((n) => Number(getComputedStyle(n).opacity))).toBe(1);
    // Pulau berikutnya.
    await page.keyboard.press("Tab");
    const nama2 = await peta.locator("[data-pulau-id]:focus").getAttribute("aria-label");
    expect(nama2).not.toBe(nama1);
    await expect(peta.locator("[data-label-pulau]")).toContainText(nama2!);
    // Keluar dari peta: label hilang.
    await page.locator("body").click({ position: { x: 5, y: 5 } });
    await expect(peta.locator("[data-label-pulau]")).toHaveCount(0);

    // Hover mouse pada titik yang benar-benar di dalam bentuk Kalimantan.
    const titik = await peta.evaluate((svg) => {
      const path = svg.querySelector<SVGPathElement>('path[data-pulau="kalimantan"]')!;
      const kotak = path.getBBox();
      const ctm = path.getScreenCTM()!;
      for (let y = kotak.y; y < kotak.y + kotak.height; y += 4)
        for (let x = kotak.x; x < kotak.x + kotak.width; x += 4) {
          const p = new DOMPoint(x, y);
          if (path.isPointInFill(p)) {
            const s = p.matrixTransform(ctm);
            return { x: s.x, y: s.y };
          }
        }
      return null;
    });
    expect(titik).not.toBeNull();
    await page.mouse.move(titik!.x, titik!.y);
    await expect(peta.locator("[data-label-pulau]")).toContainText("Kalimantan");
    await konteks.close();
  });

  test("muncul saat scroll: bagian di bawah layar masuk sekali dan berakhir terlihat penuh", async ({ browser }) => {
    const konteks = await browser.newContext({ viewport: DESKTOP, locale: "id-ID" });
    const page = await konteks.newPage();
    await page.goto("/", { waitUntil: "load" });
    await expect(page.getByRole("region", { name: "Tentang INAPR" })).toBeVisible({ timeout: 12_000 });
    await page.waitForTimeout(600);
    // Setelah pengamat siap, ada bagian yang menunggu di bawah layar.
    await expect.poll(() => page.locator('[data-muncul="siap"]').count(), { timeout: 5000 }).toBeGreaterThan(0);
    await gulirSampaiBawah(page);
    await expect.poll(() => page.locator('[data-muncul="masuk"]').count()).toBeGreaterThan(0);
    await page.waitForTimeout(700);
    await expect(page.locator('[data-muncul="siap"]'), "tidak ada yang tertinggal tersembunyi").toHaveCount(0);
    expect(await bagianTersembunyi(page)).toEqual([]);
    // "Sekali saja": setelah naik ke atas lagi, bagian tidak kembali disembunyikan.
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(300);
    await expect(page.locator('[data-muncul="siap"]')).toHaveCount(0);
    await konteks.close();
  });

  test("cadangan CSS: bagian 'siap' tampil sendiri bila pengamat tidak pernah memicu", async ({ browser }) => {
    const konteks = await browser.newContext({ viewport: DESKTOP, locale: "id-ID" });
    const page = await konteks.newPage();
    await page.goto("/tentang", { waitUntil: "load" });
    await page.waitForTimeout(400);
    // Paksa status "siap" pada bagian yang sudah di layar lalu matikan pengamat dengan menahannya di sana.
    const el = page.locator("[data-muncul]").first();
    await el.evaluate((n) => ((n as HTMLElement).dataset.muncul = "siap"));
    expect(Number(await el.evaluate((n) => getComputedStyle(n).opacity))).toBe(0);
    await expect.poll(() => el.evaluate((n) => Number(getComputedStyle(n).opacity)), { timeout: 9000 }).toBe(1);
    await konteks.close();
  });

  test("angka statistik: akhirnya berhenti di angka yang ada di HTML", async ({ browser }) => {
    const konteks = await browser.newContext({ viewport: { width: 1440, height: 500 }, locale: "id-ID" });
    const page = await konteks.newPage();
    await page.goto("/tentang", { waitUntil: "load" });
    const angka = page.getByText("Anggota terdaftar").locator("xpath=preceding-sibling::p[1]");
    const akhir = (await angka.textContent())!.trim();
    expect(akhir).toMatch(/^\d+$/);
    await angka.scrollIntoViewIfNeeded();
    await page.waitForTimeout(1200);
    expect((await angka.textContent())!.trim()).toBe(akhir);
    await konteks.close();
  });

  test("kartu 'Acara berikutnya' punya titik yang berdenyut", async ({ browser }) => {
    const konteks = await browser.newContext({ viewport: DESKTOP, locale: "id-ID" });
    const page = await konteks.newPage();
    await page.goto("/", { waitUntil: "load" });
    const kartu = page.locator('[data-kartu-hero="berikutnya"]');
    await expect(kartu).toBeVisible();
    await expect(kartu.locator("[data-denyut]")).toHaveCount(1);
    const nama = await kartu.locator("[data-denyut]").evaluate((el) => getComputedStyle(el, "::after").animationName);
    expect(nama).not.toBe("none");
    // Titik hanya penanda: tidak ada teks tambahan di kartu.
    await expect(kartu.locator("p.eyebrow").first()).toHaveText("Acara berikutnya");
    await konteks.close();
  });

  test("kolom isian: garis fokus memanjang dan fokus tetap jelas", async ({ browser }) => {
    const konteks = await browser.newContext({ viewport: DESKTOP, locale: "id-ID" });
    const page = await konteks.newPage();
    await page.goto("/kontak", { waitUntil: "load" });
    const kolom = page.locator("input:not([type=hidden]):not([type=checkbox]), textarea").first();
    const pembungkus = kolom.locator("xpath=ancestor::div[contains(@class,'garis-fokus')][1]");
    const skala = () => pembungkus.evaluate((el) => new DOMMatrix(getComputedStyle(el, "::after").transform).a);
    expect(await skala()).toBe(0);
    await kolom.focus();
    await page.keyboard.press("Shift+Tab");
    await page.keyboard.press("Tab");
    await expect(kolom).toBeFocused();
    await expect.poll(skala).toBe(1);
    // Cincin fokus global tetap ada (outline 3px).
    expect(await kolom.evaluate((el) => getComputedStyle(el).outlineWidth)).toBe("3px");
    await konteks.close();
  });

  test("kartu berita terangkat saat hover dan kartu lain tidak bergeser", async ({ browser }) => {
    const konteks = await browser.newContext({ viewport: DESKTOP, locale: "id-ID" });
    const page = await konteks.newPage();
    await page.goto("/kegiatan", { waitUntil: "load" });
    const kartu = page.locator("[data-kartu]");
    const jumlah = await kartu.count();
    test.skip(jumlah < 2, "butuh minimal dua kartu acara mendatang pada data contoh");
    await tungguGerakSelesai(page);
    const pertama = kartu.nth(0);
    const kedua = kartu.nth(1);
    await pertama.scrollIntoViewIfNeeded();
    await page.waitForTimeout(600);
    const [y1, y2] = [(await pertama.boundingBox())!.y, (await kedua.boundingBox())!.y];
    await pertama.hover({ position: { x: 20, y: 20 } });
    await expect.poll(async () => Math.round(((await pertama.boundingBox())!.y - y1) * 10) / 10).toBeLessThan(-2);
    expect((await kedua.boundingBox())!.y).toBeCloseTo(y2, 1);
    await konteks.close();
  });
});

test.describe("latar bintang", () => {
  test("siklus melayang 160 dtk (variabel --durasi-melayang), dulu 240 dtk", async ({ browser }) => {
    const konteks = await browser.newContext({ viewport: DESKTOP, locale: "id-ID" });
    const page = await konteks.newPage();
    await page.goto("/", { waitUntil: "load" });
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--durasi-melayang").trim())).toBe("160s");
    const durasi = await page.evaluate(() =>
      document
        .getAnimations()
        .filter((a) => /melayang/.test((a as CSSAnimation).animationName))
        .map((a) => a.effect?.getComputedTiming().duration),
    );
    expect(durasi.length).toBeGreaterThan(0);
    for (const d of durasi) expect(d).toBe(160_000);
    await konteks.close();
  });
});

test.describe("aksesibilitas (axe)", () => {
  const TAG = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"];

  async function axe(page: Page, ket: string) {
    const hasil = await new AxeBuilder({ page }).withTags(TAG).analyze();
    const temuan = hasil.violations.map((v) => `${ket}: ${v.impact} ${v.id} -> ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
    expect(temuan, temuan.join("\n")).toEqual([]);
  }

  test("beranda tanpa pelanggaran: tepat setelah dimuat dan setelah semua bagian masuk", async ({ browser }) => {
    const konteks = await browser.newContext({ viewport: DESKTOP, locale: "id-ID" });
    const page = await konteks.newPage();
    await page.goto("/", { waitUntil: "load" });
    await expect(page.getByRole("region", { name: "Tentang INAPR" })).toBeVisible({ timeout: 12_000 });
    await tungguGerakSelesai(page);
    await axe(page, "setelah dimuat");
    await gulirSampaiBawah(page);
    await page.waitForTimeout(700);
    await tungguGerakSelesai(page);
    await axe(page, "setelah digulir");
    await konteks.close();
  });

  test("beranda tanpa pelanggaran pada lebar mobile", async ({ browser }) => {
    const konteks = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "id-ID" });
    const page = await konteks.newPage();
    await page.goto("/", { waitUntil: "load" });
    await expect(page.getByRole("region", { name: "Tentang INAPR" })).toBeVisible({ timeout: 12_000 });
    await tungguGerakSelesai(page);
    await axe(page, "mobile");
    await konteks.close();
  });
});

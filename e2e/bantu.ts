// Bantuan bersama spec Playwright: akun uji, pembaca email dari log server, masuk admin/anggota, berkas uji.
import { readFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { expect, type Page } from "@playwright/test";
import { BERKAS_AKUN, LOG_SERVER } from "./lingkungan";

export type AkunUji = { admin: { email: string; sandi: string }; cronSecret: string; database: string; databaseUrl: string };

export function akunUji(): AkunUji {
  return JSON.parse(readFileSync(BERKAS_AKUN, "utf8")) as AkunUji;
}

/** Semua email (driver console) yang dikirim ke alamat tertentu, urut lama ke baru. */
export function emailKe(ke: string, pola?: RegExp): string[] {
  return readFileSync(LOG_SERVER, "utf8")
    .split("[email:console]")
    .filter((b) => b.includes(`Ke     : ${ke}`) && (!pola || pola.test(b)));
}

/** Tunggu email ke alamat itu yang cocok dengan pola, lalu kembalikan isinya. */
export async function tungguEmail(ke: string, pola: RegExp, minimal = 1): Promise<string> {
  await expect.poll(() => emailKe(ke, pola).length, { message: `email ke ${ke} cocok ${pola}`, timeout: 20_000 }).toBeGreaterThanOrEqual(minimal);
  return emailKe(ke, pola).at(-1)!;
}

export async function masukAdmin(page: Page): Promise<void> {
  const { admin } = akunUji();
  await page.goto("/admin/masuk");
  await page.getByLabel("Email").fill(admin.email);
  await page.getByLabel("Kata sandi").fill(admin.sandi);
  await page.getByRole("button", { name: "Masuk" }).click();
  await expect(page).toHaveURL(/\/admin$/);
}

/** Masuk anggota lewat kode 6 digit dari email (H1). */
export async function masukAnggota(page: Page, email: string): Promise<void> {
  const sebelum = emailKe(email, /kode ini di halaman masuk/).length;
  await page.goto("/masuk");
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Kirim tautan dan kode" }).click();
  const isi = await tungguEmail(email, /kode ini di halaman masuk/, sebelum + 1);
  const kode = isi.match(/kode ini di halaman masuk: (\d{3}) (\d{3})/)!.slice(1).join("");
  await page.locator("input[autocomplete=one-time-code]").fill(kode);
  await page.getByRole("button", { name: "Masuk", exact: true }).click();
  await expect(page).toHaveURL(/\/akun$/);
}

/** PNG polos w x h (RGB) tanpa dependensi: cukup untuk foto dan bukti pembayaran uji. */
export function buatPng(w: number, h: number, rgb: [number, number, number] = [126, 34, 54]): Buffer {
  const crc = (buf: Buffer) => {
    let c = ~0;
    for (const b of buf) {
      c ^= b;
      for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
    return ~c >>> 0;
  };
  const potong = (jenis: string, data: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const isi = Buffer.concat([Buffer.from(jenis, "ascii"), data]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(isi));
    return Buffer.concat([len, isi, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr.set([8, 2, 0, 0, 0], 8);
  const baris = Buffer.alloc(1 + w * 3);
  for (let x = 0; x < w; x++) baris.set(rgb, 1 + x * 3);
  const mentah = Buffer.concat(Array.from({ length: h }, () => baris));
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), potong("IHDR", ihdr), potong("IDAT", deflateSync(mentah)), potong("IEND", Buffer.alloc(0))]);
}

/**
 * Masalah tata letak di layar sempit: luapan horizontal dan target sentuh di bawah 44px. Tautan sebaris di dalam
 * paragraf dikecualikan (pengecualian sebaris WCAG 2.5.8). Area klik yang diperluas utilitas `sentuh` (::after)
 * ikut dihitung.
 */
export async function masalahTataLetak(page: Page): Promise<{ luber: number; kecil: string[] }> {
  return page.evaluate(() => {
    const luber = document.documentElement.scrollWidth - window.innerWidth;
    const kecil: string[] = [];
    for (const e of document.querySelectorAll<HTMLElement>("a[href], button, select, textarea, input:not([type=hidden]), summary, [role=button], [role=switch]")) {
      const b = e.getBoundingClientRect();
      if (b.width === 0 || b.height === 0) continue;
      const st = getComputedStyle(e);
      if (st.visibility === "hidden" || e.closest("[aria-hidden=true], [inert]") || e.tabIndex < 0) continue;
      if (e.tagName === "A" && st.display === "inline" && e.closest("p, dd, td")) continue;
      // Input berkas asli tersembunyi; targetnya tombol "Pilih berkas" / area unggah yang diperiksa terpisah.
      if (e instanceof HTMLInputElement && e.type === "file") continue;
      let el: HTMLElement = e;
      if (e instanceof HTMLInputElement && /checkbox|radio/.test(e.type)) {
        const lb = e.closest("label") ?? (e.id ? document.querySelector<HTMLElement>(`label[for="${e.id}"]`) : null);
        if (lb) el = lb;
      } else if (e.classList.contains("sr-only") && !e.matches(":focus")) continue;
      const bb = el.getBoundingClientRect();
      const pa = getComputedStyle(el, "::after");
      const luas = pa.content !== "none" && pa.position === "absolute";
      const h = Math.max(bb.height, luas ? parseFloat(pa.height) || 0 : 0);
      const w = Math.max(bb.width, luas ? parseFloat(pa.width) || 0 : 0);
      if (h < 44 || w < 24) {
        const teks = (e.textContent || e.getAttribute("aria-label") || (e as HTMLInputElement).name || "").trim().replace(/\s+/g, " ").slice(0, 40);
        kecil.push(`${e.tagName.toLowerCase()} "${teks}" ${Math.round(w)}x${Math.round(h)}`);
      }
    }
    return { luber, kecil: [...new Set(kecil)] };
  });
}

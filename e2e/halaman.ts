// Daftar halaman yang diperiksa spec aksesibilitas dan responsif. Id dan slug dinamis diambil dari database uji
// (data contoh seed).
import { expect, type Browser, type BrowserContext, type Page } from "@playwright/test";
import mysql from "mysql2/promise";
import { akunUji, masukAdmin, masukAnggota } from "./bantu";

export type Halaman = { nama: string; path: string; area: "publik" | "anggota" | "admin" };

export async function daftarHalaman(): Promise<Halaman[]> {
  const db = await mysql.createConnection({ uri: akunUji().databaseUrl, timezone: "Z" });
  try {
    const satu = async (sql: string) => ((await db.query<mysql.RowDataPacket[]>(sql))[0][0] ?? {}) as Record<string, string | number>;
    const webinar = await satu("select slug from kegiatan where status='terbit' and mulai > now() and jenis='webinar' order by mulai limit 1");
    const lalu = await satu("select slug from kegiatan where status='terbit' and mulai < now() order by mulai desc limit 1");
    const berita = await satu("select slug from berita where status='terbit' order by id limit 1");
    const sert = await satu("select kode from sertifikat limit 1");
    const menunggu = await satu("select id from anggota where status_pendaftaran='menunggu' order by id limit 1");
    const disetujui = await satu("select id from anggota where status_pendaftaran='disetujui' order by id limit 1");
    const bayar = await satu("select id from pembayaran order by id limit 1");
    const p = (nama: string, path: string, area: Halaman["area"] = "publik"): Halaman => ({ nama, path, area });
    return [
      p("beranda", "/"),
      p("tentang", "/tentang"),
      p("kegiatan", "/kegiatan"),
      p("detail kegiatan", `/kegiatan/${webinar.slug}`),
      p("detail kegiatan lalu", `/kegiatan/${lalu.slug}`),
      p("daftar webinar", `/kegiatan/${webinar.slug}/daftar`),
      p("direktori", "/anggota"),
      p("berita", "/berita"),
      p("artikel", `/berita/${berita.slug}`),
      p("publikasi", "/publikasi"),
      p("kontak", "/kontak"),
      p("privasi", "/privasi"),
      p("daftar anggota", "/daftar"),
      p("pendaftaran terkirim", "/daftar/terkirim"),
      p("sertifikat", "/sertifikat"),
      p("klaim sertifikat", "/sertifikat/klaim"),
      p("verifikasi sertifikat", `/sertifikat/${sert.kode}`),
      p("404", "/halaman-yang-tidak-ada"),
      p("masuk anggota", "/masuk"),
      p("masuk admin", "/admin/masuk"),
      p("lupa kata sandi", "/admin/lupa-kata-sandi"),
      p("halaman anggota", "/akun", "anggota"),
      p("perpanjang", "/akun/perpanjang", "anggota"),
      p("admin ringkasan", "/admin", "admin"),
      p("admin pendaftaran", "/admin/pendaftaran", "admin"),
      p("admin periksa", `/admin/pendaftaran/${menunggu.id}`, "admin"),
      p("admin anggota", "/admin/anggota", "admin"),
      p("admin detail anggota", `/admin/anggota/${disetujui.id}`, "admin"),
      p("admin tambah anggota", "/admin/anggota/baru", "admin"),
      p("admin kegiatan", "/admin/kegiatan", "admin"),
      p("admin kehadiran", "/admin/kehadiran", "admin"),
      p("admin berita", "/admin/berita", "admin"),
      p("admin publikasi", "/admin/publikasi", "admin"),
      p("admin invoice", "/admin/invoice", "admin"),
      p("admin detail invoice", `/admin/invoice/${bayar.id}`, "admin"),
      p("admin audit log", "/admin/audit-log", "admin"),
      p("admin pengguna", "/admin/pengguna", "admin"),
      p("admin pengaturan", "/admin/pengaturan", "admin"),
    ];
  } finally {
    await db.end();
  }
}

/**
 * Satu konteks peramban per area (publik tanpa sesi, anggota contoh, admin awal). Tanpa `emailAnggota` konteks
 * anggota dibiarkan tanpa sesi (hemat kode masuk: dibatasi 3 per email per 15 menit).
 */
export async function konteksArea(browser: Browser, emailAnggota?: string): Promise<Record<Halaman["area"], BrowserContext>> {
  const publik = await browser.newContext();
  const anggota = await browser.newContext();
  const admin = await browser.newContext();
  if (emailAnggota) {
    const pa = await anggota.newPage();
    await masukAnggota(pa, emailAnggota);
    await pa.close();
  }
  const pd = await admin.newPage();
  await masukAdmin(pd);
  await pd.close();
  return { publik, anggota, admin };
}

/**
 * Email anggota contoh seed yang aktif. `urutan` berbeda per spec supaya setiap spec memakai anggota sendiri (batas
 * kode masuk per email), dan anggota buatan spec alur (email *.e2e@) tidak pernah dipakai.
 */
export async function emailAnggotaContoh(urutan = 0): Promise<string> {
  const db = await mysql.createConnection({ uri: akunUji().databaseUrl, timezone: "Z" });
  try {
    const [[r]] = await db.query<mysql.RowDataPacket[]>(
      "select email from anggota where status_pendaftaran='disetujui' and berlaku_sampai >= curdate() and email not like '%.e2e@%' order by id limit 1 offset ?",
      [urutan],
    );
    return String(r!.email);
  } finally {
    await db.end();
  }
}

export async function buka(page: Page, path: string): Promise<void> {
  const r = await page.goto(path, { waitUntil: "networkidle" });
  expect(r, `respons ${path}`).not.toBeNull();
  // Suspense selesai: tidak ada kerangka memuat yang tersisa.
  await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
}

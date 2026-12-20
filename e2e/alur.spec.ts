// Smoke alur utama, berurutan dalam satu tes (tiap tahap bergantung pada tahap sebelumnya):
// daftar anggota (N7-N8) -> terkirim (N3) -> admin masuk dan menyetujui (A1, B2) -> anggota masuk dengan kode (H1)
// -> halaman anggota dan unduh kartu (H2) -> daftar webinar (N4) -> admin menandai hadir (B3) -> klaim sertifikat (N6)
// -> verifikasi publik (H3).
//
// Satu-satunya data yang disiapkan langsung di database: webinar uji, dan waktu mulainya dimajukan ke masa lalu
// setelah pendaftaran (meniru "acara sudah berlangsung"; sertifikat hanya bisa diklaim setelah acara dimulai).
// Koneksi memakai timezone "Z" seperti aplikasi (src/db/index.ts): semua waktu disimpan UTC.
import { expect, test, type Page } from "@playwright/test";
import mysql from "mysql2/promise";
import { akunUji, buatPng, masukAdmin, masukAnggota, tungguEmail } from "./bantu";

const EMAIL = "rani.e2e@kampus.ac.id";
const NAMA = "Rani Pratiwi E2E";
const SLUG = "uji-e2e-webinar";
const JUDUL = "Uji E2E Webinar Visi Komputer";

const png = (nama: string, rgb?: [number, number, number]) => ({ name: nama, mimeType: "image/png", buffer: buatPng(160, 200, rgb) });

async function lanjut(page: Page, tombol: string, judulBerikut: string) {
  await page.getByRole("button", { name: tombol }).click();
  await expect(page.getByRole("heading", { name: judulBerikut })).toBeVisible();
}

test("alur utama: daftar, disetujui, masuk, kartu, webinar, hadir, sertifikat, verifikasi", async ({ browser }) => {
  const db = await mysql.createConnection({ uri: akunUji().databaseUrl, timezone: "Z" });
  const tamu = await browser.newPage();
  const admin = await browser.newPage();
  let kodeSertifikat = "";

  try {
    await test.step("daftar anggota 4 langkah sampai terkirim", async () => {
      await tamu.goto("/daftar");
      // Formulir terlihat sejak awal; draf dipulihkan dari sessionStorage setelah hidrasi. Tunggu penanda "dimuat"
      // supaya isian tidak tertimpa pemulihan draf.
      await expect(tamu.locator("ol[aria-label='Langkah pendaftaran']")).toHaveAttribute("data-dimuat", "ya");
      await tamu.getByLabel("Email").fill(EMAIL);
      await tamu.getByLabel("Nama lengkap").fill(NAMA);
      await tamu.getByLabel("Asal institusi").fill("Universitas Uji E2E");
      await tamu.getByLabel("No. HP").fill("081234567890");
      await lanjut(tamu, "Lanjut ke profil", "Profil");

      await tamu.locator("input[type=file][accept*=image]").first().setInputFiles(png("foto.png", [200, 160, 170]));
      await expect(tamu.getByAltText("Pratinjau foto")).toBeVisible();
      await tamu.locator("fieldset", { hasText: "Area riset" }).locator("label").first().click();
      await tamu.getByLabel("Profil singkat").fill("Peneliti visi komputer untuk uji end-to-end.");
      await lanjut(tamu, "Lanjut ke pembayaran", "Pembayaran");

      await tamu.locator("input[type=file][name=bukti]").setInputFiles(png("bukti.png"));
      await expect(tamu.getByText(/^bukti\./)).toBeVisible();
      await lanjut(tamu, "Tinjau pendaftaran", "Tinjau dan kirim");

      await expect(tamu.getByText(EMAIL).first()).toBeVisible();
      await tamu.getByText("Saya sudah membaca dan setuju").click();
      // Tautan di dalam label persetujuan harus tetap bisa diklik (tidak tertutup area sentuh label).
      const [privasi] = await Promise.all([tamu.waitForEvent("popup"), tamu.locator("label[for=f-setuju]").getByRole("link", { name: "Kebijakan privasi" }).click()]);
      await expect(privasi).toHaveURL(/\/privasi$/);
      await privasi.close();
      await expect(tamu.getByLabel(/Saya sudah membaca dan setuju/)).toBeChecked();
      await tamu.getByRole("button", { name: "Kirim pendaftaran" }).click();
      await expect(tamu).toHaveURL(/\/daftar\/terkirim/);
      await expect(tamu.getByText("Pendaftaran terkirim", { exact: true })).toBeVisible();
      await tungguEmail(EMAIL, /Subjek/);
    });

    await test.step("admin masuk dan menyetujui pendaftaran", async () => {
      await masukAdmin(admin);
      await admin.goto("/admin/pendaftaran");
      await expect(admin.getByText(NAMA).first()).toBeVisible();
      const [[baris]] = await db.query<mysql.RowDataPacket[]>("select id from anggota where email=?", [EMAIL]);
      await admin.goto(`/admin/pendaftaran/${baris!.id}`);
      await admin.getByRole("button", { name: "Setujui dan terbitkan" }).click();
      const sambutan = await tungguEmail(EMAIL, /Selamat bergabung di INAPR/);
      expect(sambutan).toContain("kartu-anggota.pdf");
    });

    await test.step("anggota masuk dengan kode, melihat status, mengunduh kartu", async () => {
      await masukAnggota(tamu, EMAIL);
      const [[a]] = await db.query<mysql.RowDataPacket[]>("select nomor_anggota from anggota where email=?", [EMAIL]);
      await expect(tamu.getByText(`No. ${a!.nomor_anggota}`).filter({ visible: true }).first()).toBeVisible();
      await expect(tamu.getByText("Aktif", { exact: true }).filter({ visible: true }).first()).toBeVisible();
      const kartu = await tamu.request.get("/akun/kartu");
      expect(kartu.status()).toBe(200);
      expect(kartu.headers()["content-type"]).toBe("application/pdf");
      expect((await kartu.body()).subarray(0, 5).toString()).toBe("%PDF-");
    });

    await test.step("daftar webinar", async () => {
      const besok = new Date(Date.now() + 2 * 86_400_000);
      await db.query(
        "insert into kegiatan (slug, judul, jenis, mulai, status, sertifikat_aktif, lokasi_atau_tautan, tampil_di_beranda, dibuat_pada, diperbarui_pada) values (?, ?, 'webinar', ?, 'terbit', 1, 'https://zoom.us/j/123', 0, now(), now())",
        [SLUG, JUDUL, besok],
      );
      await tamu.goto(`/kegiatan/${SLUG}`);
      await expect(tamu.getByRole("heading", { name: JUDUL })).toBeVisible();
      await tamu.goto(`/kegiatan/${SLUG}/daftar`);
      await tamu.getByLabel("Email").fill(EMAIL);
      await tamu.getByLabel("Nama lengkap").fill(NAMA);
      await tamu.getByLabel("Asal institusi").fill("Universitas Uji E2E");
      await tamu.getByLabel("No. HP").fill("081234567890");
      await tamu.locator("label", { hasText: "Belum" }).click();
      await tamu.getByRole("button", { name: "Daftar webinar" }).click();
      await expect(tamu.getByRole("heading", { name: "Kamu terdaftar." })).toBeVisible();
      await tungguEmail(EMAIL, /Kamu terdaftar/);
    });

    await test.step("acara berlangsung, admin menandai hadir", async () => {
      await db.query("update kegiatan set mulai = ?, selesai = ? where slug = ?", [new Date(Date.now() - 3 * 3_600_000), new Date(Date.now() - 3_600_000), SLUG]);
      const [[k]] = await db.query<mysql.RowDataPacket[]>("select id from kegiatan where slug=?", [SLUG]);
      await admin.goto(`/admin/kehadiran?kegiatan=${k!.id}`);
      const saklar = admin.getByRole("switch", { name: `Hadir: ${NAMA}` });
      await expect(saklar).toHaveAttribute("aria-checked", "false");
      await saklar.click();
      await expect(saklar).toHaveAttribute("aria-checked", "true");
    });

    await test.step("klaim sertifikat", async () => {
      await tamu.goto("/sertifikat/klaim");
      await tamu.getByLabel("Email").fill(EMAIL);
      const pilihan = tamu.getByLabel("Webinar");
      const nilai = await pilihan.locator("option", { hasText: JUDUL }).getAttribute("value");
      await pilihan.selectOption(nilai!);
      await tamu.getByRole("button", { name: "Cek sertifikat" }).click();
      await expect(tamu.getByText("Sertifikatmu siap.").first()).toBeVisible();
      kodeSertifikat = (await tamu.locator("text=/SERT-[A-Z0-9]+/").first().innerText()).match(/SERT-[A-Z0-9]+/)![0];
      await tungguEmail(EMAIL, /Sertifikat .* sudah terbit/);
    });

    await test.step("verifikasi sertifikat publik", async () => {
      const umum = await browser.newPage();
      await umum.goto(`/sertifikat/${kodeSertifikat}`);
      await expect(umum.getByText("Sertifikat ini sah.").first()).toBeVisible();
      await expect(umum.getByText(NAMA).first()).toBeVisible();
      await umum.close();
    });
  } finally {
    await db.end();
  }
});

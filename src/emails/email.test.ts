// Tes template email M1-M3: tata letak tabel dengan CSS inline, versi teks biasa, escape isi pengguna, dan
// tanggal Bahasa Indonesia.
import { describe, expect, it } from "vitest";
import { emailKodeMasuk, emailResetSandi, emailUndanganPengurus } from "./auth";
import { esc, tautan, ukuranKb } from "./dasar";
import {
  emailPendaftaranDiterima,
  emailPenolakan,
  emailPengingat,
  emailPerpanjanganDiterima,
  emailPerpanjanganDitolak,
  emailSambutan,
  frasaSisaHari,
} from "./keanggotaan";
import { emailKonfirmasiWebinar, emailSertifikat } from "./kegiatan";

const PENANDATANGAN = { nama: "[Nama Ketua]", jabatan: "President INAPR" };

const semua = {
  kodeMasuk: emailKodeMasuk({ nama: "Anindya Putri, M.Kom.", kode: "482913", tautan: "https://inapr.org/masuk/tautan?t=abc", menit: 15 }),
  reset: emailResetSandi({ nama: "Dewi", tautan: "https://inapr.org/admin/lupa-kata-sandi?token=x", menit: 30 }),
  undangan: emailUndanganPengurus({ nama: "Budi", pengundang: "Dewi", peran: "Admin", tautan: "https://inapr.org/x", jam: 72 }),
  diterima: emailPendaftaranDiterima({ nama: "Anindya Putri", institusi: "Universitas [Nama]", biaya: 100000 }),
  sambutan: emailSambutan({
    nama: "Anindya Putri, M.Kom.",
    nomorAnggota: "20261210001",
    berlakuSampai: "2027-12-10",
    tautanMasuk: "https://inapr.org/masuk",
    penandatangan: PENANDATANGAN,
    lampiran: [
      { nama: "kartu-anggota.pdf", ukuranByte: 30_720 },
      { nama: "surat-sambutan.pdf", ukuranByte: 20_480 },
    ],
  }),
  penolakan: emailPenolakan({ nama: "Maya", alasan: "Bukti pembayaran tidak terbaca.", tautanDaftar: "https://inapr.org/daftar" }),
  webinar: emailKonfirmasiWebinar({
    judul: "Visi Komputer Terapan",
    waktu: "Kamis, 10 Desember 2026 · 13.30 WIB",
    tautan: "https://zoom.us/j/1",
    belumTelegram: true,
    anggota: null,
    tautanKalender: "https://inapr.org/kegiatan/x/kalender",
    tautanDaftar: "https://inapr.org/daftar",
  }),
  pengingat: emailPengingat({
    nomorAnggota: "20261210001",
    berlakuSampai: "2027-12-10",
    sisaHari: 30,
    biaya: 100000,
    lamaBerlakuBulan: 12,
    tautanPerpanjang: "https://inapr.org/akun/perpanjang",
  }),
  sertifikat: emailSertifikat({
    nama: "Anindya Putri",
    judul: "Visi Komputer Terapan",
    kode: "SERT-7K2M9QXA4B",
    namaBerkas: "sertifikat-visi-komputer-terapan.pdf",
    ukuranByte: 52_000,
    teksVerifikasi: "inapr.org/sertifikat",
    tautanAkun: "https://inapr.org/akun",
  }),
  perpanjangDiterima: emailPerpanjanganDiterima({
    nama: "Anindya Putri",
    nomorAnggota: "20261210001",
    berlakuSampai: "2028-12-10",
    tautanAkun: "https://inapr.org/akun",
    lampiran: [{ nama: "kartu-anggota.pdf", ukuranByte: 30_000 }],
  }),
  perpanjangDitolak: emailPerpanjanganDitolak({ nama: "Anindya", alasan: "Nominal kurang.", tautanPerpanjang: "https://inapr.org/akun/perpanjang" }),
};

describe("kerangka email", () => {
  it.each(Object.entries(semua))("%s: tabel + CSS inline, tanpa <style>/<script>, ada teks biasa dan kaki", (_n, e) => {
    expect(e.html.startsWith("<!doctype html>")).toBe(true);
    expect(e.html).toContain('lang="id"');
    expect(e.html).toContain('role="presentation"');
    expect(e.html).not.toMatch(/<style|<script|<link /i);
    // Satu-satunya <div> adalah praheader tersembunyi; blok isi memakai tabel.
    expect(e.html.match(/<div/g)?.length).toBe(1);
    // Tidak ada atribut class: semua gaya inline.
    expect(e.html).not.toMatch(/\sclass=/);
    expect(e.html).toContain("Email ini dikirim otomatis.");
    expect(e.teks).toContain("Email ini dikirim otomatis.");
    expect(e.teks).not.toMatch(/<[a-z]/i);
    expect(e.subjek.length).toBeGreaterThan(5);
  });

  it("escape: isi dari pengguna tidak bisa menyisipkan HTML", () => {
    const e = emailPenolakan({ nama: "<b>Maya</b>", alasan: `<script>alert(1)</script>\nbaris "dua"`, tautanDaftar: "https://inapr.org/daftar" });
    expect(e.html).not.toContain("<script>");
    expect(e.html).toContain("&lt;script&gt;");
    expect(e.html).toContain("baris &quot;dua&quot;");
    expect(e.html).toContain("<br>"); // baris baru alasan dipertahankan
    expect(esc(`a&b<'>`)).toBe("a&amp;b&lt;&#39;&gt;");
  });

  it("tautan: hanya http(s)/mailto yang jadi <a>; placeholder tampil sebagai teks", () => {
    expect(tautan("[Tautan grup]")).toBe("[Tautan grup]");
    expect(tautan("javascript:alert(1)", "x")).toBe("x");
    expect(tautan("https://t.me/inapr", "grup")).toContain('href="https://t.me/inapr"');
  });

  it("ukuran lampiran dalam KB", () => {
    expect(ukuranKb(30_720)).toBe("30 KB");
    expect(ukuranKb(100)).toBe("1 KB");
  });
});

describe("isi email sesuai board", () => {
  it("M1 kiri: kode dipisah 3-3, tombol Masuk sekarang", () => {
    expect(semua.kodeMasuk.subjek).toBe("Tautan dan kode masuk halaman anggota");
    expect(semua.kodeMasuk.html).toContain("482 913");
    expect(semua.kodeMasuk.html).toContain("Halo, Anindya.");
    expect(semua.kodeMasuk.html).toContain(">Masuk sekarang</a>");
  });

  it("M1 kanan: sambutan dengan nomor, tanggal Indonesia, lampiran, langkah, salam", () => {
    const e = semua.sambutan;
    expect(e.subjek).toBe("Selamat bergabung di INAPR");
    expect(e.html).toContain("Selamat bergabung, Anindya.");
    expect(e.html).toContain("20261210001");
    expect(e.html).toContain("Berlaku sampai 10 Desember 2027");
    expect(e.html).toContain("kartu-anggota.pdf");
    expect(e.html).toContain("surat-sambutan.pdf");
    expect(e.html).toContain("30 KB");
    expect(e.html).toContain("Langkah berikutnya");
    expect(e.html).toContain("President INAPR");
    expect(e.teks).toContain("- kartu-anggota.pdf (30 KB)");
    // Tanpa lampiran (PDF gagal dibuat): baris "Terlampir" tidak muncul.
    const tanpa = emailSambutan({ nama: "A", nomorAnggota: "1", berlakuSampai: "2027-01-31", tautanMasuk: "https://x", penandatangan: PENANDATANGAN, lampiran: [] });
    expect(tanpa.html).not.toContain("Terlampir");
    expect(tanpa.html).toContain("31 Januari 2027");
  });

  it("M2 kiri: penolakan dengan alasan dan tombol Daftar lagi", () => {
    expect(semua.penolakan.subjek).toBe("Pendaftaran keanggotaan INAPR belum dapat disetujui");
    expect(semua.penolakan.html).toContain("Alasan dari pengurus");
    expect(semua.penolakan.html).toContain("Bukti pembayaran tidak terbaca.");
    expect(semua.penolakan.html).toContain(">Daftar lagi</a>");
  });

  it("M2 kanan: konfirmasi webinar dengan waktu WIB, aturan sertifikat, kalender", () => {
    const e = semua.webinar;
    expect(e.subjek).toBe("Kamu terdaftar: Visi Komputer Terapan");
    expect(e.html).toContain("Kamis, 10 Desember 2026 · 13.30 WIB");
    expect(e.html).toContain("Sertifikat hanya untuk anggota INAPR yang hadir.");
    expect(e.html).toContain("Belum bergabung di grup Telegram INAPR?");
    expect(e.html).toContain(">Tambahkan ke kalender</a>");
  });

  it("M3 kiri: pengingat '[N] hari lagi' dengan tanggal Indonesia dan biaya dari pengaturan", () => {
    const e = semua.pengingat;
    expect(e.subjek).toBe("Keanggotaan INAPR berakhir 30 hari lagi");
    expect(e.html).toContain("Keanggotaanmu segera berakhir.");
    expect(e.html).toContain("10 Desember 2027");
    expect(e.html).toContain("Nomor anggota 20261210001");
    expect(e.html).toContain("Perpanjang Rp100.000 per tahun");
    expect(e.html).toContain(">Perpanjang keanggotaan</a>");
    expect(e.html).toContain("Sudah memperpanjang? Abaikan email ini.");
    expect(frasaSisaHari(7)).toBe("berakhir 7 hari lagi");
    expect(frasaSisaHari(1)).toBe("berakhir besok");
    expect(frasaSisaHari(0)).toBe("berakhir hari ini");
  });

  it("M3 kanan: sertifikat terbit dengan pil lampiran dan kode verifikasi", () => {
    const e = semua.sertifikat;
    expect(e.subjek).toBe("Sertifikat Visi Komputer Terapan sudah terbit");
    expect(e.html).toContain("Sertifikatmu siap, Anindya.");
    expect(e.html).toContain("SERT-7K2M9QXA4B");
    expect(e.html).toContain("51 KB");
    expect(e.html).toContain(">Unduh dari halaman anggota</a>");
  });

  it("perpanjangan: diterima menyebut tanggal baru + kartu, ditolak menyebut alasan", () => {
    expect(semua.perpanjangDiterima.html).toContain("10 Desember 2028");
    expect(semua.perpanjangDiterima.html).toContain("kartu-anggota.pdf");
    expect(semua.perpanjangDitolak.html).toContain("Nominal kurang.");
    expect(semua.perpanjangDitolak.html).toContain(">Kirim bukti lagi</a>");
  });
});

import { describe, expect, it } from "vitest";
import { bersihkanArea, escapeLike, urutkanArea } from "./direktori";
import { bagianTanggal, formatJam, formatRupiah, formatTanggal, menitBaca } from "./format";
import { uraiIsi } from "./isi";
import { statusPendaftaranKegiatan, sudahLewat } from "./kegiatan";
import { TOPIK_KONTAK } from "@/db/schema";
import { BATAS_PESAN_PER_IP, dariFormData, FIELD_HONEYPOT, galatPerField, masihDalamBatas, skemaPesanKontak, TOPIK } from "./kontak";
import { hrefDenganKueri, jumlahMuat, nomorHalaman, pilihan, tahunValid, teksCari } from "./parameter";
import { berkasPublikValid, jenisTautan, tempatPublik, urlMedia } from "./tautan";

const wib = (s: string) => new Date(`${s}+07:00`);

describe("format", () => {
  it("memakai kalender dan jam WIB", () => {
    // 17:30 UTC = 00:30 WIB hari berikutnya
    expect(bagianTanggal(new Date("2026-12-31T17:30:00Z"))).toEqual({
      tgl: "1",
      bulan: "Januari",
      bulanPendek: "Jan",
      tahun: "2027",
      jam: "00.30",
    });
    expect(bagianTanggal(wib("2026-08-22T09:05:00")).bulanPendek).toBe("Agu");
    expect(formatTanggal(wib("2027-01-14T10:00:00"))).toBe("14 Januari 2027");
  });

  it("menulis rentang jam", () => {
    expect(formatJam(wib("2027-01-14T10:00:00"), wib("2027-01-14T12:00:00"))).toBe("10.00–12.00 WIB");
    expect(formatJam(wib("2027-01-14T10:00:00"))).toBe("10.00 WIB");
    expect(formatJam(wib("2027-01-14T10:00:00"), wib("2027-01-15T12:00:00"))).toBe("10.00 WIB");
  });

  it("menulis rupiah seperti desain", () => {
    expect(formatRupiah(100000)).toBe("Rp100.000");
    expect(formatRupiah(1250000)).toBe("Rp1.250.000");
  });

  it("menghitung menit baca minimal 1", () => {
    expect(menitBaca("")).toBe(1);
    expect(menitBaca(Array(401).fill("kata").join(" "))).toBe(3);
  });
});

describe("uraiIsi", () => {
  it("memecah paragraf dan kutipan", () => {
    expect(uraiIsi("Satu.\r\n\r\nDua\nbaris.\n\n> Kutipan\n> lanjut\n\n\n")).toEqual([
      { jenis: "paragraf", teks: "Satu." },
      { jenis: "paragraf", teks: "Dua\nbaris." },
      { jenis: "kutipan", teks: "Kutipan\nlanjut" },
    ]);
  });

  it("tidak menafsirkan HTML", () => {
    expect(uraiIsi("<script>x</script>")).toEqual([{ jenis: "paragraf", teks: "<script>x</script>" }]);
    expect(uraiIsi(null)).toEqual([]);
    expect(uraiIsi(">")).toEqual([]);
  });
});

describe("tautan", () => {
  it("membedakan URL, berkas publik, dan placeholder", () => {
    expect(jenisTautan("https://doi.org/10.1/x")).toEqual({ jenis: "url", href: "https://doi.org/10.1/x" });
    expect(jenisTautan("publik/publikasi/a.pdf")).toEqual({ jenis: "berkas", href: "/media/publik/publikasi/a.pdf" });
    expect(jenisTautan("[Tautan DOI]")).toEqual({ jenis: "placeholder", teks: "[Tautan DOI]" });
    expect(jenisTautan("  ")).toEqual({ jenis: "kosong" });
    expect(jenisTautan("javascript:alert(1)")).toEqual({ jenis: "placeholder", teks: "javascript:alert(1)" });
  });

  it("menolak path berkas yang tidak aman", () => {
    for (const p of ["publik/../rahasia.pdf", "/publik/a.pdf", "bukti/a.jpg", "publik/a.exe", "publik/.env.pdf", "publik//a.pdf"]) {
      expect(berkasPublikValid(p)).toBe(false);
    }
    expect(urlMedia("publik/berita/sampul-1.webp")).toBe("/media/publik/berita/sampul-1.webp");
  });

  it("tidak membocorkan tautan rapat daring", () => {
    expect(tempatPublik("https://zoom.us/j/123")).toBe("Daring");
    expect(tempatPublik("meet.google.com/abc")).toBe("Daring");
    expect(tempatPublik("Aula Gedung A")).toBe("Aula Gedung A");
    expect(tempatPublik(null)).toBeNull();
  });
});

describe("status pendaftaran kegiatan", () => {
  const dasar = { mulai: wib("2027-01-14T10:00:00"), selesai: wib("2027-01-14T12:00:00"), pendaftaranDitutup: null, kuota: null };

  it("dibuka, penuh, ditutup, selesai", () => {
    expect(statusPendaftaranKegiatan(dasar, 10, wib("2027-01-01T00:00:00"))).toBe("dibuka");
    expect(statusPendaftaranKegiatan({ ...dasar, kuota: 3 }, 3, wib("2027-01-01T00:00:00"))).toBe("penuh");
    expect(statusPendaftaranKegiatan({ ...dasar, kuota: 3 }, 2, wib("2027-01-01T00:00:00"))).toBe("dibuka");
    expect(
      statusPendaftaranKegiatan({ ...dasar, pendaftaranDitutup: wib("2027-01-13T23:59:00") }, 0, wib("2027-01-14T00:00:00")),
    ).toBe("ditutup");
    expect(statusPendaftaranKegiatan(dasar, 0, wib("2027-01-14T10:30:00"))).toBe("ditutup");
    expect(statusPendaftaranKegiatan(dasar, 0, wib("2027-01-14T12:01:00"))).toBe("selesai");
  });

  it("kegiatan tanpa waktu selesai lewat setelah mulai", () => {
    expect(sudahLewat({ mulai: wib("2027-01-14T10:00:00"), selesai: null }, wib("2027-01-14T10:01:00"))).toBe(true);
  });
});

describe("formulir kontak", () => {
  const sah = { nama: "  Anindya ", email: " Anindya@Kampus.AC.ID ", topik: "kerja_sama", pesan: "Halo, kami ingin bekerja sama." };

  it("menerima dan merapikan input sah", () => {
    expect(skemaPesanKontak.parse(sah)).toEqual({
      nama: "Anindya",
      email: "anindya@kampus.ac.id",
      topik: "kerja_sama",
      pesan: "Halo, kami ingin bekerja sama.",
    });
  });

  it("memberi galat per field dalam Bahasa Indonesia", () => {
    const hasil = skemaPesanKontak.safeParse({ nama: "", email: "bukan-email", topik: "spam", pesan: "pendek" });
    expect(hasil.success).toBe(false);
    if (hasil.success) return;
    expect(galatPerField(hasil.error)).toEqual({
      nama: "Nama wajib diisi.",
      email: "Format email belum benar.",
      topik: "Pilih salah satu topik.",
      pesan: "Pesan minimal 10 karakter.",
    });
  });

  it("membaca FormData termasuk honeypot", () => {
    const fd = new FormData();
    fd.set("nama", "A");
    fd.set(FIELD_HONEYPOT, "http://spam.example");
    expect(dariFormData(fd)).toEqual({ nama: "A", email: "", topik: "", pesan: "", honeypot: "http://spam.example" });
  });

  it("daftar topik sama dengan enum database", () => {
    expect([...TOPIK]).toEqual([...TOPIK_KONTAK]);
  });

  it("membatasi laju per IP", () => {
    expect(masihDalamBatas(BATAS_PESAN_PER_IP - 1)).toBe(true);
    expect(masihDalamBatas(BATAS_PESAN_PER_IP)).toBe(false);
  });
});

describe("direktori dan parameter", () => {
  it("escape wildcard LIKE", () => {
    expect(escapeLike("50%_a\\b")).toBe("50\\%\\_a\\\\b");
  });

  it("mengurutkan area riset", () => {
    const hitung = new Map([
      ["Citra medis", 2],
      ["Visi komputer", 12],
      ["Pengolahan citra", 2],
      ["Area baru", 2],
    ]);
    expect(urutkanArea(hitung)).toEqual(["Visi komputer", "Pengolahan citra", "Citra medis", "Area baru"]);
    expect(bersihkanArea(["a", 1, null, "b"])).toEqual(["a", "b"]);
    expect(bersihkanArea("bukan array")).toEqual([]);
  });

  it("memvalidasi parameter URL", () => {
    expect(nomorHalaman("3")).toBe(3);
    expect(nomorHalaman("-1")).toBe(1);
    expect(nomorHalaman("abc")).toBe(1);
    expect(nomorHalaman(undefined)).toBe(1);
    expect(jumlahMuat("999")).toBe(20);
    expect(teksCari("   ")).toBeUndefined();
    expect(teksCari("x".repeat(150))).toHaveLength(100);
    expect(pilihan("webinar", ["webinar", "seminar"] as const)).toBe("webinar");
    expect(pilihan("konser", ["webinar"] as const)).toBeUndefined();
    expect(tahunValid("2026")).toBe(2026);
    expect(tahunValid("26")).toBeUndefined();
    expect(hrefDenganKueri("/anggota", { q: "budi", area: undefined, halaman: 2 })).toBe("/anggota?q=budi&halaman=2");
    expect(hrefDenganKueri("/anggota", {})).toBe("/anggota");
  });
});

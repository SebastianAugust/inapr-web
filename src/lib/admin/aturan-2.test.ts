import { describe, expect, it } from "vitest";
import { isiPolos, tautanAman, teksPolos, uraiInline, uraiIsi } from "@/lib/publik/isi";
import { aksenAudit, aksiCocok, kalimatAudit } from "./audit-tampil";
import {
  bagianWib,
  buatSlug,
  doiUntukFormulir,
  normalkanDoi,
  pilihSlugUnik,
  ringkasanDariIsi,
  skemaBerita,
  skemaKegiatan,
  skemaPublikasi,
  statusBeritaAdmin,
  statusKegiatanAdmin,
  waktuDariWib,
} from "./konten-aturan";
import { contohBerlakuSampai, skemaBiaya, skemaMasaBerlaku, skemaUnggahan } from "./pengaturan-aturan";
import { periksaUbahPengguna, PESAN_DIRI_SENDIRI, PESAN_SUPERADMIN_TERAKHIR, statusPengguna, teksTerakhirMasuk } from "./pengguna-aturan";

describe("markdown sederhana", () => {
  it("blok paragraf, kutipan, dan daftar", () => {
    expect(uraiIsi("Pembuka **tebal**.\n\n> Kutipan\n\n- satu\n- dua\nlanjut paragraf\n\n* tiga")).toEqual([
      { jenis: "paragraf", teks: "Pembuka **tebal**." },
      { jenis: "kutipan", teks: "Kutipan" },
      { jenis: "daftar", butir: ["satu", "dua"] },
      { jenis: "paragraf", teks: "lanjut paragraf" },
      { jenis: "daftar", butir: ["tiga"] },
    ]);
  });

  it("inline tebal, miring, tautan aman", () => {
    expect(uraiInline("a **b [c](/x)** *d* [situs](https://inapr.org) [x](javascript:alert(1)) 2 * 3 * 4")).toEqual([
      { jenis: "teks", teks: "a " },
      { jenis: "tebal", isi: [{ jenis: "teks", teks: "b " }, { jenis: "tautan", href: "/x", isi: [{ jenis: "teks", teks: "c" }] }] },
      { jenis: "teks", teks: " " },
      { jenis: "miring", isi: [{ jenis: "teks", teks: "d" }] },
      { jenis: "teks", teks: " " },
      { jenis: "tautan", href: "https://inapr.org", isi: [{ jenis: "teks", teks: "situs" }] },
      { jenis: "teks", teks: " [x](javascript:alert(1)) 2 * 3 * 4" },
    ]);
    expect(tautanAman("/berita/a")).toBe(true);
    expect(tautanAman("//evil.example")).toBe(false);
    expect(tautanAman("mailto:sekretariat@inapr.org")).toBe(true);
  });

  it("teks polos tanpa penanda", () => {
    expect(teksPolos("**Halo** *dunia* [INAPR](https://inapr.org)")).toBe("Halo dunia INAPR");
    expect(isiPolos("Satu **dua**\n\n- a\n- b")).toBe("Satu dua\n\na; b");
  });
});

describe("aturan konten", () => {
  it("slug", () => {
    expect(buatSlug("Webinar: Visi Komputer & AI 2027")).toBe("webinar-visi-komputer-ai-2027");
    expect(buatSlug("[Judul webinar]")).toBe("judul-webinar");
    expect(buatSlug("Pengenalan Citra Résumé")).toBe("pengenalan-citra-resume");
    expect(buatSlug("!!!", "berita")).toBe("berita");
    expect(buatSlug("a".repeat(400)).length).toBe(150);
    expect(pilihSlugUnik("a", new Set(["a", "a-2"]))).toBe("a-3");
    expect(pilihSlugUnik("b", new Set(["a"]))).toBe("b");
  });

  it("tanggal dan jam WIB", () => {
    expect(waktuDariWib("2027-01-14", "10:00")?.toISOString()).toBe("2027-01-14T03:00:00.000Z");
    expect(waktuDariWib("2027-01-01", "03.30")?.toISOString()).toBe("2026-12-31T20:30:00.000Z");
    expect(waktuDariWib("2027-02-30", "10:00")).toBeNull();
    expect(waktuDariWib("2027-01-14", "24:00")).toBeNull();
    expect(bagianWib(new Date("2026-12-31T20:30:00Z"))).toEqual({ tanggal: "2027-01-01", jam: "03:30" });
  });

  it("status kegiatan dan berita", () => {
    const sekarang = new Date("2026-12-18T03:00:00Z");
    const dasar = { mulai: new Date("2027-01-14T03:00:00Z"), selesai: null, pendaftaranDitutup: null, kuota: 2 };
    expect(statusKegiatanAdmin({ ...dasar, status: "draf" }, 0, sekarang)).toBe("draf");
    expect(statusKegiatanAdmin({ ...dasar, status: "terbit" }, 1, sekarang)).toBe("dibuka");
    expect(statusKegiatanAdmin({ ...dasar, status: "terbit" }, 2, sekarang)).toBe("penuh");
    expect(statusKegiatanAdmin({ ...dasar, mulai: new Date("2026-12-01T03:00:00Z"), status: "terbit" }, 0, sekarang)).toBe("selesai");
    expect(statusBeritaAdmin({ status: "terbit", terbitPada: new Date("2026-12-20T00:00:00Z") }, sekarang)).toBe("terjadwal");
    expect(statusBeritaAdmin({ status: "terbit", terbitPada: new Date("2026-12-01T00:00:00Z") }, sekarang)).toBe("terbit");
    expect(statusBeritaAdmin({ status: "draf", terbitPada: null }, sekarang)).toBe("draf");
  });

  it("skema kegiatan", () => {
    const dasar = {
      judul: "Webinar uji",
      jenis: "webinar",
      tanggal: "2027-01-14",
      jam: "10:00",
      lokasiAtauTautan: " Zoom ",
      kuota: "",
      deskripsi: "",
      tampilDiBeranda: true,
      sertifikatAktif: false,
      status: "terbit",
    };
    const ok = skemaKegiatan.parse(dasar);
    expect(ok).toMatchObject({ judul: "Webinar uji", kuota: null, lokasiAtauTautan: "Zoom", deskripsi: null, mulai: new Date("2027-01-14T03:00:00Z") });
    expect(skemaKegiatan.safeParse({ ...dasar, kuota: "0" }).success).toBe(false);
    const salahJam = skemaKegiatan.safeParse({ ...dasar, jam: "25:00" });
    expect(salahJam.success ? null : salahJam.error.issues[0]?.path).toEqual(["jam"]);
    const salahTgl = skemaKegiatan.safeParse({ ...dasar, tanggal: "2027-13-01" });
    expect(salahTgl.success ? null : salahTgl.error.issues[0]?.path).toEqual(["tanggal"]);
  });

  it("skema berita: terbit wajib isi, jadwal", () => {
    const dasar = { judul: "Berita uji", kategori: "berita", isi: "", waktuTerbit: "sekarang", tanggalTerbit: "", jamTerbit: "", status: "draf" };
    expect(skemaBerita.parse(dasar)).toMatchObject({ status: "draf", jadwal: null });
    expect(skemaBerita.safeParse({ ...dasar, status: "terbit" }).success).toBe(false);
    expect(skemaBerita.parse({ ...dasar, isi: "Isi", status: "terbit", waktuTerbit: "jadwal", tanggalTerbit: "2027-01-02", jamTerbit: "08:00" }).jadwal?.toISOString()).toBe(
      "2027-01-02T01:00:00.000Z",
    );
    expect(skemaBerita.safeParse({ ...dasar, waktuTerbit: "jadwal", tanggalTerbit: "besok" }).success).toBe(false);
  });

  it("skema publikasi dan DOI", () => {
    const s = skemaPublikasi(2026);
    const dasar = { jenis: "jurnal", judul: "Artikel uji", penulis: " A ,B,, C ", tahun: "2026", doi: "10.1234/abc.5", status: "terbit" };
    expect(s.parse(dasar)).toMatchObject({ penulis: "A, B, C", tahun: 2026, doi: "https://doi.org/10.1234/abc.5" });
    expect(s.safeParse({ ...dasar, tahun: "2028" }).success).toBe(false);
    expect(s.safeParse({ ...dasar, doi: "bukan doi" }).success).toBe(false);
    expect(normalkanDoi("doi: 10.5555/x")).toBe("https://doi.org/10.5555/x");
    expect(doiUntukFormulir("https://doi.org/10.5555/x")).toBe("10.5555/x");
  });

  it("ringkasan dari isi", () => {
    expect(ringkasanDariIsi("**Satu** dua.\n\nParagraf kedua.")).toBe("Satu dua.");
    const r = ringkasanDariIsi(`${"kata ".repeat(100)}akhir`, 50);
    expect(r.length).toBeLessThanOrEqual(50);
    expect(r.endsWith("…")).toBe(true);
  });
});

describe("aturan pengaturan", () => {
  it("rentang nilai", () => {
    expect(skemaBiaya.parse({ biaya_keanggotaan: "150.000", rekening_bank: "BCA", rekening_nomor: "123-456", rekening_pemilik: "INAPR" }).biaya_keanggotaan).toBe(150000);
    expect(skemaBiaya.safeParse({ biaya_keanggotaan: "-1", rekening_bank: "", rekening_nomor: "", rekening_pemilik: "" }).success).toBe(false);
    expect(skemaBiaya.safeParse({ biaya_keanggotaan: "100", rekening_bank: "", rekening_nomor: "12a", rekening_pemilik: "" }).success).toBe(false);
    expect(skemaMasaBerlaku.safeParse({ lama_berlaku_bulan: "0", ambang_segera_berakhir_hari: "30" }).success).toBe(false);
    expect(skemaMasaBerlaku.safeParse({ lama_berlaku_bulan: "61", ambang_segera_berakhir_hari: "30" }).success).toBe(false);
    expect(skemaMasaBerlaku.safeParse({ lama_berlaku_bulan: "1", ambang_segera_berakhir_hari: "30" }).success).toBe(false);
    expect(skemaMasaBerlaku.parse({ lama_berlaku_bulan: "24", ambang_segera_berakhir_hari: "45" })).toEqual({ lama_berlaku_bulan: 24, ambang_segera_berakhir_hari: 45 });
    expect(skemaUnggahan.safeParse({ batas_upload_mb: "6" }).success).toBe(false);
    expect(skemaUnggahan.parse({ batas_upload_mb: "3" }).batas_upload_mb).toBe(3);
  });

  it("contoh berlaku sampai", () => {
    expect(contohBerlakuSampai("2026-12-10", 12)).toBe("Berlaku sampai 10 Desember 2027");
    expect(contohBerlakuSampai("2027-01-31", 1)).toBe("Berlaku sampai 28 Februari 2027");
    expect(contohBerlakuSampai("2026-12-10", 0)).toBeNull();
  });
});

describe("aturan pengguna", () => {
  const sa = { id: 1, peran: "superadmin" as const, aktif: true };
  it("tidak boleh menurunkan atau menonaktifkan diri sendiri", () => {
    expect(periksaUbahPengguna({ pelakuId: 1, target: sa, baru: { peran: "admin", aktif: true }, superadminAktifLain: 3 })).toBe(PESAN_DIRI_SENDIRI);
    expect(periksaUbahPengguna({ pelakuId: 1, target: sa, baru: { peran: "superadmin", aktif: false }, superadminAktifLain: 3 })).toBe(PESAN_DIRI_SENDIRI);
    expect(periksaUbahPengguna({ pelakuId: 1, target: sa, baru: { peran: "superadmin", aktif: true }, superadminAktifLain: 0 })).toBeNull();
  });
  it("minimal satu superadmin aktif", () => {
    expect(periksaUbahPengguna({ pelakuId: 2, target: sa, baru: { peran: "admin", aktif: true }, superadminAktifLain: 0 })).toBe(PESAN_SUPERADMIN_TERAKHIR);
    expect(periksaUbahPengguna({ pelakuId: 2, target: sa, baru: { peran: "admin", aktif: true }, superadminAktifLain: 1 })).toBeNull();
    expect(periksaUbahPengguna({ pelakuId: 2, target: { id: 3, peran: "admin", aktif: true }, baru: { peran: "admin", aktif: false }, superadminAktifLain: 0 })).toBeNull();
  });
  it("status dan waktu masuk terakhir", () => {
    const sekarang = new Date("2026-12-18T05:00:00Z");
    expect(statusPengguna({ peran: "admin", aktif: true, terakhirMasuk: null })).toBe("diundang");
    expect(statusPengguna({ peran: "superadmin", aktif: false, terakhirMasuk: sekarang })).toBe("nonaktif");
    expect(teksTerakhirMasuk(new Date("2026-12-18T03:40:00Z"), sekarang)).toBe("hari ini 10.40");
    expect(teksTerakhirMasuk(new Date("2026-12-11T02:02:00Z"), sekarang)).toBe("11 Des 09.02");
    expect(teksTerakhirMasuk(new Date("2025-12-11T02:02:00Z"), sekarang)).toBe("11 Des 2025 09.02");
    expect(teksTerakhirMasuk(null, sekarang)).toBe("belum masuk");
  });
});

describe("tampilan audit", () => {
  it("kalimat", () => {
    expect(kalimatAudit("pengaturan.ubah", { kunci: "biaya_keanggotaan", dari: "100000", ke: "150000" })).toBe(
      "Mengubah biaya keanggotaan dari Rp100.000 ke Rp150.000",
    );
    expect(kalimatAudit("pengaturan.ubah", { kunci: "lama_berlaku_bulan", dari: "12", ke: "24" })).toBe("Mengubah lama masa berlaku dari 12 bulan ke 24 bulan");
    expect(kalimatAudit("pendaftaran.tolak", { alasan: "bukti pembayaran tidak terbaca" })).toBe(
      "Menolak pendaftaran, alasan: bukti pembayaran tidak terbaca",
    );
    expect(kalimatAudit("pengguna.ubah", { peranDari: "admin", peranKe: "superadmin" })).toBe("Mengubah peran dari Pengurus ke Superadmin");
    expect(kalimatAudit("aksi.asing", null)).toBe("aksi.asing");
  });
  it("aksen dan pencarian", () => {
    expect(aksenAudit("pendaftaran.setujui")).toBe("sukses");
    expect(aksenAudit("pendaftaran.tolak")).toBe("bahaya");
    expect(aksenAudit("pengaturan.ubah")).toBe("crimson");
    expect(aksenAudit("admin.masuk")).toBe("netral");
    expect(aksenAudit("pengguna.undang")).toBe("peringatan");
    expect(aksiCocok("menyetujui")).toEqual(["pendaftaran.setujui"]);
    expect(aksiCocok("")).toEqual([]);
  });
});

import { describe, expect, it } from "vitest";
import {
  ALFABET_KODE,
  anggotaAktif,
  buatKodeAcak,
  buatKodeSertifikat,
  namaBerkasSertifikat,
  normalkanKodeKartu,
  normalkanKodeSertifikat,
  putuskanKlaim,
  skemaDaftarWebinar,
  skemaKlaim,
  statusSertifikatPeserta,
} from "./aturan";

const HARI_INI = "2026-12-18";
const AKTIF = { statusPendaftaran: "disetujui" as const, berlakuSampai: "2027-12-10" };

describe("kode sertifikat", () => {
  it("format SERT- + 10 karakter base32 Crockford", () => {
    for (let i = 0; i < 200; i++) expect(buatKodeSertifikat()).toMatch(/^SERT-[0-9ABCDEFGHJKMNPQRSTVWXYZ]{10}$/);
    expect(ALFABET_KODE).toHaveLength(32);
    expect(ALFABET_KODE).not.toMatch(/[ILOU]/);
  });

  it("acak: 20.000 kode tanpa duplikat dan semua huruf alfabet terpakai", () => {
    const kode = new Set(Array.from({ length: 20_000 }, () => buatKodeSertifikat()));
    expect(kode.size).toBe(20_000);
    const huruf = new Set([...kode].flatMap((k) => [...k.slice(5)]));
    expect(huruf.size).toBe(32);
  });

  it("sumber acak bisa disuntik (deterministik di tes)", () => {
    expect(buatKodeAcak(4, () => 0)).toBe("0000");
    expect(buatKodeSertifikat(() => 31)).toBe("SERT-ZZZZZZZZZZ");
  });

  it("normalisasi masukan pengguna", () => {
    expect(normalkanKodeSertifikat("SERT-7K2M9QXA4B")).toBe("SERT-7K2M9QXA4B");
    expect(normalkanKodeSertifikat("  sert 7k2m-9qxa4b ")).toBe("SERT-7K2M9QXA4B");
    expect(normalkanKodeSertifikat("7K2M9QXA4B")).toBe("SERT-7K2M9QXA4B");
    // O -> 0, I/L -> 1 (salah baca dari kertas)
    expect(normalkanKodeSertifikat("SERT-7K2M9QXAOI")).toBe("SERT-7K2M9QXA01");
    expect(normalkanKodeSertifikat("SERT-LK2M9QXA4B")).toBe("SERT-1K2M9QXA4B");
    for (const salah of ["", "SERT-", "SERT-7K2M9Q", "SERT-7K2M9QXA4BB", "SERT-7K2M9QXA4U", "<script>", null, 12, "x".repeat(100)]) {
      expect(normalkanKodeSertifikat(salah)).toBeNull();
    }
    expect(normalkanKodeKartu("7k2m9qxa4b")).toBe("7K2M9QXA4B");
    expect(normalkanKodeKartu("SERT-7K2M9QXA4B")).toBeNull();
  });
});

describe("aturan klaim sertifikat", () => {
  const hadir = { hadir: true };

  it("anggota aktif dan hadir: terbit", () => {
    expect(putuskanKlaim({ anggota: AKTIF, pendaftar: hadir, sudahTerbit: false, hariIni: HARI_INI })).toBe("terbit");
  });

  it("galat 1: bukan anggota (tidak ada, menunggu, ditolak)", () => {
    expect(putuskanKlaim({ anggota: null, pendaftar: hadir, sudahTerbit: false, hariIni: HARI_INI })).toBe("bukan-anggota");
    expect(putuskanKlaim({ anggota: { statusPendaftaran: "menunggu", berlakuSampai: null }, pendaftar: hadir, sudahTerbit: false, hariIni: HARI_INI })).toBe("bukan-anggota");
    expect(putuskanKlaim({ anggota: { statusPendaftaran: "ditolak", berlakuSampai: null }, pendaftar: hadir, sudahTerbit: false, hariIni: HARI_INI })).toBe("bukan-anggota");
  });

  it("anggota yang masa berlakunya lewat tidak berhak (kedaluwarsa); berlaku sampai hari ini masih aktif", () => {
    const lewat = { statusPendaftaran: "disetujui" as const, berlakuSampai: "2026-12-17" };
    expect(putuskanKlaim({ anggota: lewat, pendaftar: hadir, sudahTerbit: false, hariIni: HARI_INI })).toBe("kedaluwarsa");
    const hariIni = { statusPendaftaran: "disetujui" as const, berlakuSampai: HARI_INI };
    expect(putuskanKlaim({ anggota: hariIni, pendaftar: hadir, sudahTerbit: false, hariIni: HARI_INI })).toBe("terbit");
  });

  it("galat 2: belum hadir (tidak terdaftar atau belum ditandai)", () => {
    expect(putuskanKlaim({ anggota: AKTIF, pendaftar: null, sudahTerbit: false, hariIni: HARI_INI })).toBe("belum-hadir");
    expect(putuskanKlaim({ anggota: AKTIF, pendaftar: { hadir: false }, sudahTerbit: false, hariIni: HARI_INI })).toBe("belum-hadir");
  });

  it("galat 3: sertifikat sudah terbit", () => {
    expect(putuskanKlaim({ anggota: AKTIF, pendaftar: hadir, sudahTerbit: true, hariIni: HARI_INI })).toBe("sudah-terbit");
  });

  it("urutan: keanggotaan diperiksa sebelum kehadiran", () => {
    expect(putuskanKlaim({ anggota: null, pendaftar: null, sudahTerbit: false, hariIni: HARI_INI })).toBe("bukan-anggota");
  });

  it("anggotaAktif", () => {
    expect(anggotaAktif(AKTIF, HARI_INI)).toBe(true);
    expect(anggotaAktif(null, HARI_INI)).toBe(false);
    expect(anggotaAktif({ statusPendaftaran: "disetujui", berlakuSampai: null }, HARI_INI)).toBe(false);
  });
});

describe("status sertifikat peserta (B3)", () => {
  it("terbit / menunggu / tidak berhak", () => {
    const dasar = { punyaSertifikat: false, anggotaAktif: true, hadir: true, sertifikatAktif: true };
    expect(statusSertifikatPeserta(dasar)).toBe("menunggu");
    expect(statusSertifikatPeserta({ ...dasar, punyaSertifikat: true })).toBe("terbit");
    expect(statusSertifikatPeserta({ ...dasar, anggotaAktif: false })).toBe("tidak-berhak");
    expect(statusSertifikatPeserta({ ...dasar, hadir: false })).toBe("tidak-berhak");
    expect(statusSertifikatPeserta({ ...dasar, sertifikatAktif: false })).toBe("tidak-berhak");
  });
});

describe("skema formulir", () => {
  const sah = { email: " Anindya@Kampus.AC.ID ", nama: "Anindya Putri, M.Kom.", institusi: "Universitas [Nama]", telepon: "0812-3456-7890", telegram: "belum" };

  it("daftar webinar: email huruf kecil, telepon dinormalkan", () => {
    const r = skemaDaftarWebinar.parse(sah);
    expect(r.email).toBe("anindya@kampus.ac.id");
    expect(r.telepon).toBe("081234567890");
    expect(r.telegram).toBe("belum");
  });

  it("daftar webinar: galat per field", () => {
    const r = skemaDaftarWebinar.safeParse({ ...sah, email: "bukan-email", telegram: "mungkin", nama: "" });
    expect(r.success).toBe(false);
    const path = new Set(r.error!.issues.map((i) => i.path[0]));
    expect(path).toEqual(new Set(["email", "telegram", "nama"]));
  });

  it("klaim: kegiatan wajib angka positif", () => {
    expect(skemaKlaim.parse({ email: "A@B.id", kegiatan: "12" })).toEqual({ email: "a@b.id", kegiatan: 12 });
    expect(skemaKlaim.safeParse({ email: "a@b.id", kegiatan: "" }).success).toBe(false);
    expect(skemaKlaim.safeParse({ email: "a@b.id", kegiatan: "-1" }).success).toBe(false);
  });

  it("nama berkas sertifikat aman", () => {
    expect(namaBerkasSertifikat("Pengenalan Pola: Citra Médis!")).toBe("sertifikat-pengenalan-pola-citra-medis.pdf");
    expect(namaBerkasSertifikat("***")).toBe("sertifikat-inapr.pdf");
  });
});

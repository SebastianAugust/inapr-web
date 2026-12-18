import { describe, expect, it } from "vitest";
import { hitungBerlakuSampai, hitungPerpanjangan, statusAnggota } from "./keanggotaan";
import { selisihHari, tambahBulan, tanggalJakarta, uraiTanggal } from "./tanggal";

/** Instan pada jam tertentu WIB (UTC+7). */
const wib = (iso: string) => new Date(`${iso}+07:00`);

describe("tanggal kalender Asia/Jakarta", () => {
  it("mengambil tanggal menurut WIB, bukan UTC", () => {
    // 9 Des 2026 17:30 UTC = 10 Des 2026 00:30 WIB
    expect(tanggalJakarta(new Date("2026-12-09T17:30:00Z"))).toBe("2026-12-10");
    // 10 Des 2026 16:59 UTC = 10 Des 2026 23:59 WIB
    expect(tanggalJakarta(new Date("2026-12-10T16:59:59Z"))).toBe("2026-12-10");
  });

  it("menolak tanggal yang tidak ada atau formatnya salah", () => {
    expect(() => uraiTanggal("2026-02-29")).toThrow(RangeError);
    expect(() => uraiTanggal("2026-13-01")).toThrow(RangeError);
    expect(() => uraiTanggal("10-12-2026")).toThrow(RangeError);
    expect(() => tanggalJakarta(new Date("bukan tanggal"))).toThrow(RangeError);
    expect(uraiTanggal("2028-02-29")).toEqual({ tahun: 2028, bulan: 2, hari: 29 });
  });

  it("tambahBulan melewati pergantian tahun dan memotong ke akhir bulan", () => {
    expect(tambahBulan("2026-11-30", 3)).toBe("2027-02-28");
    expect(tambahBulan("2026-03-31", -1)).toBe("2026-02-28");
    expect(tambahBulan("2026-12-10", 0)).toBe("2026-12-10");
  });

  it("selisihHari", () => {
    expect(selisihHari("2026-12-17", "2026-12-22")).toBe(5);
    expect(selisihHari("2026-12-31", "2027-01-01")).toBe(1);
    expect(selisihHari("2028-02-28", "2028-03-01")).toBe(2);
    expect(selisihHari("2026-12-22", "2026-12-17")).toBe(-5);
  });
});

describe("hitungBerlakuSampai", () => {
  it("contoh spek: disetujui 10 Des 2026, 12 bulan = 10 Des 2027", () => {
    expect(hitungBerlakuSampai("2026-12-10", 12)).toBe("2027-12-10");
    expect(hitungBerlakuSampai(wib("2026-12-10T10:42:00"), 12)).toBe("2027-12-10");
  });

  it("memakai tanggal WIB dari instan persetujuan", () => {
    // Disetujui 10 Des 00:30 WIB (masih 9 Des di UTC) tetap dihitung dari 10 Des.
    expect(hitungBerlakuSampai(new Date("2026-12-09T17:30:00Z"), 12)).toBe("2027-12-10");
  });

  it("31 Jan + 1 bulan = hari terakhir Februari", () => {
    expect(hitungBerlakuSampai("2027-01-31", 1)).toBe("2027-02-28");
    expect(hitungBerlakuSampai("2028-01-31", 1)).toBe("2028-02-29"); // kabisat
    expect(hitungBerlakuSampai("2026-08-31", 1)).toBe("2026-09-30");
    expect(hitungBerlakuSampai("2026-03-31", 11)).toBe("2027-02-28");
  });

  it("tahun kabisat: 29 Feb + 12 bulan = 28 Feb, 28 Feb + 12 bulan menuju kabisat tetap 28 Feb", () => {
    expect(hitungBerlakuSampai("2028-02-29", 12)).toBe("2029-02-28");
    expect(hitungBerlakuSampai("2027-02-28", 12)).toBe("2028-02-28");
    expect(hitungBerlakuSampai("2028-02-29", 48)).toBe("2032-02-29");
    expect(hitungBerlakuSampai("2027-03-29", 11)).toBe("2028-02-29");
  });

  it("menolak lama berlaku yang tidak masuk akal", () => {
    expect(() => hitungBerlakuSampai("2026-12-10", 0)).toThrow(RangeError);
    expect(() => hitungBerlakuSampai("2026-12-10", 1.5)).toThrow(RangeError);
  });
});

describe("hitungPerpanjangan", () => {
  it("masa berlaku lama belum lewat: ditambah dari tanggal berakhir lama", () => {
    expect(hitungPerpanjangan("2027-12-10", "2027-11-20", 12)).toBe("2028-12-10");
  });

  it("diperpanjang tepat di hari berakhir: masih dihitung dari tanggal berakhir lama", () => {
    expect(hitungPerpanjangan("2027-12-10", wib("2027-12-10T21:00:00"), 12)).toBe("2028-12-10");
  });

  it("sudah kedaluwarsa: dihitung dari tanggal persetujuan", () => {
    expect(hitungPerpanjangan("2025-11-20", "2026-12-17", 12)).toBe("2027-12-17");
    expect(hitungPerpanjangan("2027-12-10", "2027-12-11", 12)).toBe("2028-12-11");
  });

  it("tanpa masa berlaku lama: dihitung dari tanggal persetujuan", () => {
    expect(hitungPerpanjangan(null, "2026-12-17", 12)).toBe("2027-12-17");
  });

  it("aturan akhir bulan dan kabisat tetap berlaku", () => {
    expect(hitungPerpanjangan("2028-02-29", "2028-02-01", 12)).toBe("2029-02-28");
    expect(hitungPerpanjangan("2027-01-31", "2027-01-15", 1)).toBe("2027-02-28");
  });
});

describe("statusAnggota", () => {
  const hariIni = wib("2026-12-17T09:00:00");

  it("mengikuti contoh board B5 pada 17 Des 2026 dengan ambang 30 hari", () => {
    expect(statusAnggota("2027-12-10", hariIni, 30)).toBe("aktif"); // Anindya Putri
    expect(statusAnggota("2026-12-22", hariIni, 30)).toBe("segera_berakhir"); // Dewi Lestari
    expect(statusAnggota("2026-12-19", hariIni, 30)).toBe("segera_berakhir"); // Hana Safitri
    expect(statusAnggota("2025-11-20", hariIni, 30)).toBe("kedaluwarsa"); // Fajar Nugroho
  });

  it("batas: hari berakhir masih segera berakhir, sehari sesudahnya kedaluwarsa", () => {
    expect(statusAnggota("2026-12-17", hariIni, 30)).toBe("segera_berakhir");
    expect(statusAnggota("2026-12-16", hariIni, 30)).toBe("kedaluwarsa");
    expect(statusAnggota("2027-01-16", hariIni, 30)).toBe("segera_berakhir"); // sisa tepat 30 hari
    expect(statusAnggota("2027-01-17", hariIni, 30)).toBe("aktif"); // sisa 31 hari
  });

  it("memakai hari WIB: 23:30 WIB 10 Des 2027 masih aktif, 00:30 WIB 11 Des kedaluwarsa", () => {
    expect(statusAnggota("2027-12-10", wib("2027-12-10T23:30:00"), 0)).toBe("segera_berakhir");
    expect(statusAnggota("2027-12-10", wib("2027-12-11T00:30:00"), 0)).toBe("kedaluwarsa");
  });

  it("ambang 0 berarti tidak ada masa segera berakhir sebelum hari terakhir", () => {
    expect(statusAnggota("2026-12-18", hariIni, 0)).toBe("aktif");
    expect(() => statusAnggota("2026-12-18", hariIni, -1)).toThrow(RangeError);
  });
});

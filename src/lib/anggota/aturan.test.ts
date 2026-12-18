// Tes murni pemilihan penerima pengingat (H-30/H-7) dan keadaan perpanjangan (H2/H4).
import { describe, expect, it } from "vitest";
import {
  bolehPerpanjang,
  hariPengingat,
  keadaanPerpanjangan,
  pengingatJatuhTempo,
  pilihPenerimaPengingat,
  sisaHari,
  type CalonPengingat,
} from "./aturan";

// 18 Des 2026 10.00 WIB.
const SEKARANG = new Date("2026-12-18T03:00:00Z");

const calon = (id: number, berlakuSampai: string, o: Partial<CalonPengingat> = {}): CalonPengingat => ({
  anggotaId: id,
  email: `a${id}@uji.test`,
  nomorAnggota: `2026120${String(id).padStart(4, "0")}`,
  berlakuSampai,
  perpanjanganMenunggu: false,
  sudahTerkirim: [],
  ...o,
});

describe("hari pengingat", () => {
  it("ambang pengaturan lalu H-7; ambang <= 7 hanya satu pengingat", () => {
    expect(hariPengingat(30)).toEqual([30, 7]);
    expect(hariPengingat(60)).toEqual([60, 7]);
    expect(hariPengingat(7)).toEqual([7]);
    expect(hariPengingat(3)).toEqual([3]);
    expect(hariPengingat(0)).toEqual([0]);
  });

  it("sisa hari memakai kalender WIB (berlaku sampai hari ini = 0)", () => {
    expect(sisaHari("2026-12-18", SEKARANG)).toBe(0);
    expect(sisaHari("2027-01-17", SEKARANG)).toBe(30);
    expect(sisaHari("2026-12-17", SEKARANG)).toBe(-1);
    // 23.30 WIB tanggal 18 masih tanggal 18 (UTC sudah 16.30).
    expect(sisaHari("2026-12-25", new Date("2026-12-18T16:30:00Z"))).toBe(7);
  });

  it("jendela jatuh tempo: 30..8 = h-30, 7..0 = h-7, di luar = null", () => {
    expect(pengingatJatuhTempo(31, 30)).toBeNull();
    expect(pengingatJatuhTempo(30, 30)).toEqual({ hari: 30, jenis: "h-30" });
    expect(pengingatJatuhTempo(8, 30)).toEqual({ hari: 30, jenis: "h-30" });
    expect(pengingatJatuhTempo(7, 30)).toEqual({ hari: 7, jenis: "h-7" });
    expect(pengingatJatuhTempo(0, 30)).toEqual({ hari: 7, jenis: "h-7" });
    expect(pengingatJatuhTempo(-1, 30)).toBeNull();
    expect(pengingatJatuhTempo(45, 45)).toEqual({ hari: 45, jenis: "h-45" });
    expect(pengingatJatuhTempo(5, 5)).toEqual({ hari: 5, jenis: "h-5" });
  });
});

describe("pilih penerima pengingat", () => {
  it("memilih yang jatuh tempo dan melewati yang jauh, kedaluwarsa, atau sedang menunggu perpanjangan", () => {
    const hasil = pilihPenerimaPengingat(
      [
        calon(1, "2027-01-17"), // sisa 30 -> h-30
        calon(2, "2026-12-25"), // sisa 7 -> h-7
        calon(3, "2027-01-18"), // sisa 31 -> belum
        calon(4, "2026-12-17"), // kedaluwarsa -> tidak
        calon(5, "2026-12-20", { perpanjanganMenunggu: true }), // sedang diperiksa -> tidak
        calon(6, "2026-12-18"), // hari terakhir -> h-7
      ],
      SEKARANG,
      30,
    );
    expect(hasil.map((h) => [h.anggotaId, h.jenis, h.sisaHari])).toEqual([
      [1, "h-30", 30],
      [2, "h-7", 7],
      [6, "h-7", 0],
    ]);
  });

  it("idempoten: jenis yang sudah tercatat tidak dipilih lagi", () => {
    const sudah = pilihPenerimaPengingat(
      [calon(1, "2027-01-10", { sudahTerkirim: ["h-30"] }), calon(2, "2026-12-22", { sudahTerkirim: ["h-30", "h-7"] })],
      SEKARANG,
      30,
    );
    expect(sudah).toEqual([]);
  });

  it("h-30 tercatat tidak menghalangi h-7; h-7 tercatat membuat h-30 tidak dikirim lagi", () => {
    const hasil = pilihPenerimaPengingat(
      [
        calon(1, "2026-12-22", { sudahTerkirim: ["h-30"] }), // sisa 4 -> h-7 tetap dikirim
        calon(2, "2027-01-05", { sudahTerkirim: ["h-7"] }), // sisa 18, h-7 sudah (mis. ambang diubah) -> tidak mundur
      ],
      SEKARANG,
      30,
    );
    expect(hasil.map((h) => [h.anggotaId, h.jenis])).toEqual([[1, "h-7"]]);
  });

  it("cron yang terlewat beberapa hari tetap mengirim satu pengingat yang paling dekat saja", () => {
    // Sisa 3 hari dan belum pernah diingatkan: hanya h-7 (bukan h-30 lalu h-7).
    const hasil = pilihPenerimaPengingat([calon(1, "2026-12-21")], SEKARANG, 30);
    expect(hasil.map((h) => h.jenis)).toEqual(["h-7"]);
  });
});

describe("perpanjangan", () => {
  it("hanya segera berakhir atau kedaluwarsa, dan tidak bila ada yang menunggu", () => {
    expect(bolehPerpanjang("aktif")).toBe(false);
    expect(bolehPerpanjang("segera_berakhir")).toBe(true);
    expect(bolehPerpanjang("kedaluwarsa")).toBe(true);
    expect(keadaanPerpanjangan("segera_berakhir", false)).toEqual({ boleh: true });
    expect(keadaanPerpanjangan("aktif", false)).toEqual({ boleh: false, alasan: "masih-aktif" });
    expect(keadaanPerpanjangan("kedaluwarsa", true)).toEqual({ boleh: false, alasan: "sedang-diperiksa" });
  });
});

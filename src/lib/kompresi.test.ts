import { describe, expect, it } from "vitest";
import { PembatasLaju } from "./batas-laju";
import { gantiEkstensi, kompresBertahap, perluKompresi, pilihLebihKecil, SISI_MAKS, TANGGA_KUALITAS, ukuranTarget } from "./kompresi";
import { TARGET_KOMPRESI_BYTE } from "./unggah";

describe("kompresi gambar (logika murni)", () => {
  it("memperkecil sisi terpanjang ke 1600 px dengan rasio terjaga", () => {
    expect(ukuranTarget(4000, 3000)).toEqual({ lebar: 1600, tinggi: 1200, diperkecil: true });
    expect(ukuranTarget(3024, 4032)).toEqual({ lebar: 1200, tinggi: 1600, diperkecil: true });
    expect(ukuranTarget(800, 600)).toEqual({ lebar: 800, tinggi: 600, diperkecil: false });
    expect(ukuranTarget(10000, 3)).toEqual({ lebar: 1600, tinggi: 1, diperkecil: true });
    expect(() => ukuranTarget(0, 10)).toThrow();
    expect(SISI_MAKS).toBe(1600);
  });

  it("hanya memproses gambar besar atau berukuran piksel berlebih", () => {
    expect(perluKompresi({ ukuran: 500_000, lebar: 1200, tinggi: 900 })).toBe(false);
    expect(perluKompresi({ ukuran: 500_000, lebar: 2400, tinggi: 900 })).toBe(true);
    expect(perluKompresi({ ukuran: TARGET_KOMPRESI_BYTE + 1, lebar: 800, tinggi: 600 })).toBe(true);
  });

  it("menurunkan kualitas bertahap sampai di bawah target", async () => {
    const dicoba: number[] = [];
    // ukuran tiruan sebanding kualitas: 0.86 -> 2,58 MB, 0.38 -> 1,14 MB, 0.3 -> 0,9 MB
    const encode = async (q: number) => {
      dicoba.push(q);
      return { size: Math.round(q * 3_000_000) };
    };
    const { hasil, kualitas } = await kompresBertahap(encode, 1_000_000);
    expect(kualitas).toBe(0.3);
    expect(hasil.size).toBeLessThanOrEqual(1_000_000);
    expect(dicoba).toEqual([...TANGGA_KUALITAS]);
  });

  it("berhenti di kualitas pertama yang cukup", async () => {
    const dicoba: number[] = [];
    const { kualitas } = await kompresBertahap(async (q) => (dicoba.push(q), { size: q * 1_000_000 }), 800_000);
    expect(kualitas).toBe(0.78);
    expect(dicoba).toEqual([0.86, 0.78]);
  });

  it("bila target tidak tercapai, memakai hasil terkecil", async () => {
    const { hasil, kualitas } = await kompresBertahap(async (q) => ({ size: 5_000_000 + q }), 1_000_000);
    expect(kualitas).toBe(0.3);
    expect(hasil.size).toBe(5_000_000.3);
  });

  it("tidak pernah memakai hasil yang lebih besar dari aslinya", () => {
    expect(pilihLebihKecil({ size: 100, n: "asli" }, { size: 200, n: "baru" }).n).toBe("asli");
    expect(pilihLebihKecil({ size: 300, n: "asli" }, { size: 200, n: "baru" }).n).toBe("baru");
  });

  it("mengganti ekstensi nama berkas", () => {
    expect(gantiEkstensi("bukti transfer.PNG", "jpg")).toBe("bukti transfer.jpg");
    expect(gantiEkstensi("foto", "jpg")).toBe("foto.jpg");
    expect(gantiEkstensi(".png", "jpg")).toBe("gambar.jpg");
  });
});

describe("pembatas laju", () => {
  it("menolak percobaan ke-(batas+1) dalam jendela, lalu pulih", () => {
    const p = new PembatasLaju(2, 1000);
    expect(p.coba("a", 0)).toBe(true);
    expect(p.coba("a", 100)).toBe(true);
    expect(p.coba("a", 200)).toBe(false);
    expect(p.coba("b", 200)).toBe(true); // kunci lain tidak terpengaruh
    expect(p.coba("a", 1001)).toBe(true); // percobaan di t=0 sudah keluar jendela
    p.bersihkan(5000);
    expect(p.jumlahKunci).toBe(0);
  });
});

import { describe, expect, it } from "vitest";
import {
  ADMIN_KUNCI_MENIT,
  ADMIN_MAKS_GAGAL,
  KODE_BERLAKU_MENIT,
  KODE_MAKS_SALAH,
  nilaiKode,
  penundaanGagal,
  peranMemenuhi,
  pesanKode,
  setelahGagal,
  sisaMenitKunci,
  skemaEmailMasuk,
  skemaKode,
  skemaSandiBaru,
  tautanBerlaku,
  tujuanAman,
  type KeadaanKode,
} from "./aturan";
import { bukaTandaTangan, buatKode, buatToken, hashKode, hashToken, samaHex, tandaTangani, tokenSahFormat } from "./token";

const T0 = new Date("2026-12-17T03:00:00Z");
const menit = (n: number) => new Date(T0.getTime() + n * 60_000);

function kode(over: Partial<KeadaanKode> = {}): KeadaanKode {
  return { dipakai: false, kedaluwarsa: menit(KODE_BERLAKU_MENIT), percobaan: 0, untukAnggota: true, ...over };
}

describe("kode masuk anggota", () => {
  it("berlaku 10 menit, hangus setelah 5 salah", () => {
    expect(KODE_BERLAKU_MENIT).toBe(10);
    expect(KODE_MAKS_SALAH).toBe(5);
  });

  it("kode cocok dan masih berlaku: berhasil", () => {
    expect(nilaiKode(kode(), true, T0)).toEqual({ hasil: "berhasil" });
    expect(nilaiKode(kode(), true, menit(9.99))).toEqual({ hasil: "berhasil" });
  });

  it("kedaluwarsa tepat pada batasnya dan sesudahnya", () => {
    expect(nilaiKode(kode(), true, menit(10))).toEqual({ hasil: "tidak_berlaku" });
    expect(nilaiKode(kode(), true, menit(11))).toEqual({ hasil: "tidak_berlaku" });
    expect(tautanBerlaku(kode(), menit(10))).toBe(false);
  });

  it("sekali pakai: kode yang sudah dipakai tidak berlaku lagi, walau cocok", () => {
    expect(nilaiKode(kode({ dipakai: true }), true, T0)).toEqual({ hasil: "tidak_berlaku" });
    expect(tautanBerlaku(kode({ dipakai: true }), T0)).toBe(false);
    expect(tautanBerlaku(kode(), T0)).toBe(true);
  });

  it("menghitung sisa percobaan lalu hangus setelah 5 salah", () => {
    const sisa: number[] = [];
    for (let p = 0; p < KODE_MAKS_SALAH; p++) {
      const h = nilaiKode(kode({ percobaan: p }), false, T0);
      expect(h.hasil).toBe("salah");
      if (h.hasil === "salah") sisa.push(h.sisa);
    }
    expect(sisa).toEqual([4, 3, 2, 1, 0]);
    // Setelah 5 salah, kode yang BENAR pun ditolak.
    expect(nilaiKode(kode({ percobaan: 5 }), true, T0)).toEqual({ hasil: "hangus" });
    expect(tautanBerlaku(kode({ percobaan: 5 }), T0)).toBe(false);
  });

  it("tantangan untuk email tidak terdaftar tidak pernah berhasil, tapi jawabannya sama dengan kode salah", () => {
    const asing = kode({ untukAnggota: false });
    expect(nilaiKode(asing, true, T0)).toEqual({ hasil: "salah", sisa: 4 });
    expect(nilaiKode(asing, false, T0)).toEqual(nilaiKode(kode(), false, T0));
    expect(nilaiKode(kode({ untukAnggota: false, percobaan: 5 }), false, T0)).toEqual({ hasil: "hangus" });
    expect(tautanBerlaku(asing, T0)).toBe(false);
  });

  it("tantangan tidak ada: tidak berlaku", () => {
    expect(nilaiKode(null, true, T0)).toEqual({ hasil: "tidak_berlaku" });
    expect(tautanBerlaku(null, T0)).toBe(false);
  });

  it("pesan ramah dalam Bahasa Indonesia", () => {
    expect(pesanKode({ hasil: "salah", sisa: 3 })).toBe("Kode salah. Sisa percobaan: 3.");
    expect(pesanKode({ hasil: "salah", sisa: 0 })).toMatch(/hangus/);
    expect(pesanKode({ hasil: "hangus" })).toMatch(/Kirim kode baru/);
    expect(pesanKode({ hasil: "tidak_berlaku" })).toMatch(/kedaluwarsa atau sudah dipakai/);
  });

  it("validasi email dan kode", () => {
    expect(skemaEmailMasuk.parse("  Anindya@Kampus.AC.id ")).toBe("anindya@kampus.ac.id");
    expect(skemaEmailMasuk.safeParse("bukan-email").success).toBe(false);
    expect(skemaKode.parse("482 913")).toBe("482913");
    expect(skemaKode.parse("004213")).toBe("004213");
    expect(skemaKode.safeParse("48291").success).toBe(false);
    expect(skemaKode.safeParse("48291a").success).toBe(false);
  });
});

describe("token dan hash", () => {
  it("token acak 256 bit, format base64url 43 karakter, tidak berulang", () => {
    const a = buatToken();
    expect(tokenSahFormat(a)).toBe(true);
    expect(buatToken()).not.toBe(a);
    expect(tokenSahFormat("pendek")).toBe(false);
    expect(tokenSahFormat(`${a.slice(0, 42)}!`)).toBe(false);
    expect(tokenSahFormat(null)).toBe(false);
    expect(hashToken(a)).toMatch(/^[a-f0-9]{64}$/);
    expect(hashToken(a)).not.toContain(a);
  });

  it("kode 6 digit termasuk awalan nol", () => {
    for (let i = 0; i < 200; i++) expect(buatKode()).toMatch(/^\d{6}$/);
  });

  it("hash kode bergantung pada rahasia dan tantangan, dibandingkan waktu konstan", () => {
    const h = hashKode("123456", "tantangan-a", "rahasia-1");
    expect(samaHex(h, hashKode("123456", "tantangan-a", "rahasia-1"))).toBe(true);
    expect(samaHex(h, hashKode("123457", "tantangan-a", "rahasia-1"))).toBe(false);
    expect(samaHex(h, hashKode("123456", "tantangan-b", "rahasia-1"))).toBe(false);
    expect(samaHex(h, hashKode("123456", "tantangan-a", "rahasia-2"))).toBe(false);
    expect(samaHex(h, "")).toBe(false);
  });

  it("cookie bertanda tangan menolak isi yang diubah", () => {
    const c = tandaTangani("42", "rahasia", "tantangan-masuk");
    expect(bukaTandaTangan(c, "rahasia", "tantangan-masuk")).toBe("42");
    expect(bukaTandaTangan(c.replace(/^42/, "43"), "rahasia", "tantangan-masuk")).toBeNull();
    expect(bukaTandaTangan(c, "rahasia-lain", "tantangan-masuk")).toBeNull();
    expect(bukaTandaTangan(c, "rahasia", "cakupan-lain")).toBeNull();
    expect(bukaTandaTangan(undefined, "rahasia", "tantangan-masuk")).toBeNull();
    expect(bukaTandaTangan("42", "rahasia", "tantangan-masuk")).toBeNull();
  });
});

describe("masuk admin", () => {
  it("kegagalan ke-5 mengunci 15 menit lalu hitungan mulai dari nol", () => {
    let gagal = 0;
    let kunci: Date | null = null;
    for (let i = 1; i < ADMIN_MAKS_GAGAL; i++) {
      ({ gagal, terkunciSampai: kunci } = setelahGagal(gagal, T0));
      expect(gagal).toBe(i);
      expect(kunci).toBeNull();
    }
    ({ gagal, terkunciSampai: kunci } = setelahGagal(gagal, T0));
    expect(gagal).toBe(0);
    expect(kunci).toEqual(menit(ADMIN_KUNCI_MENIT));
    expect(sisaMenitKunci(kunci, T0)).toBe(15);
    expect(sisaMenitKunci(kunci, menit(14.2))).toBe(1);
    expect(sisaMenitKunci(kunci, menit(15))).toBe(0);
    expect(sisaMenitKunci(null, T0)).toBe(0);
  });

  it("penundaan bertambah setelah setiap kegagalan dan dibatasi", () => {
    expect([0, 1, 2, 3, 4, 5, 9].map(penundaanGagal)).toEqual([0, 250, 500, 1000, 2000, 4000, 4000]);
  });

  it("kata sandi baru minimal 10 karakter, maksimal 72 byte, dan harus sama", () => {
    expect(skemaSandiBaru.safeParse({ sandi: "pendek", ulangi: "pendek" }).success).toBe(false);
    expect(skemaSandiBaru.safeParse({ sandi: "cukup-panjang", ulangi: "cukup-panjang" }).success).toBe(true);
    const beda = skemaSandiBaru.safeParse({ sandi: "cukup-panjang", ulangi: "cukup-panjanG" });
    expect(beda.success).toBe(false);
    expect(beda.error?.issues[0]?.path).toEqual(["ulangi"]);
    const panjang = "é".repeat(37); // 74 byte UTF-8 walau hanya 37 karakter
    expect(skemaSandiBaru.safeParse({ sandi: panjang, ulangi: panjang }).success).toBe(false);
  });

  it("tujuan setelah masuk hanya path internal di bawah awalan", () => {
    expect(tujuanAman("/admin/pengaturan", "/admin", "/admin")).toBe("/admin/pengaturan");
    expect(tujuanAman("/admin?x=1", "/admin", "/admin")).toBe("/admin?x=1");
    expect(tujuanAman("/admin", "/admin", "/admin")).toBe("/admin");
    for (const jahat of ["//evil.example/admin", "https://evil.example", "/administrator", "/\\evil", "/akun", "", null, 5, "/admin/\nx"]) {
      expect(tujuanAman(jahat, "/admin", "/admin")).toBe("/admin");
    }
  });
});

describe("penjaga peran", () => {
  it("superadmin boleh semua; admin biasa tidak boleh bagian superadmin", () => {
    expect(peranMemenuhi("superadmin", "superadmin")).toBe(true);
    expect(peranMemenuhi("superadmin", "admin")).toBe(true);
    expect(peranMemenuhi("admin", "admin")).toBe(true);
    expect(peranMemenuhi("admin", "superadmin")).toBe(false);
  });

  it("tanpa peran atau peran tidak dikenal: ditolak", () => {
    expect(peranMemenuhi(null, "admin")).toBe(false);
    expect(peranMemenuhi(undefined, "admin")).toBe(false);
    expect(peranMemenuhi("anggota" as never, "admin")).toBe(false);
    expect(peranMemenuhi("toString" as never, "admin")).toBe(false);
  });
});

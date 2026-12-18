import { beforeEach, describe, expect, it, vi } from "vitest";

// Penjaga diuji dengan DB, cookie, dan navigasi Next tiruan: yang diuji adalah keputusannya (lolos, alihkan, 404).
const keadaan = vi.hoisted(() => ({ idSesi: null as string | null, baris: [] as unknown[] }));

vi.mock("server-only", () => ({}));
vi.mock("next/server", () => ({ connection: async () => undefined }));
vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`ALIHKAN:${url}`);
  },
  notFound: () => {
    throw new Error("TIDAK_DITEMUKAN");
  },
}));
vi.mock("./sesi", () => ({ idSesiSaatIni: async () => keadaan.idSesi }));
vi.mock("@/db", () => {
  const rantai = {
    select: () => rantai,
    from: () => rantai,
    innerJoin: () => rantai,
    where: () => rantai,
    limit: async () => keadaan.baris,
  };
  return { getDb: () => rantai };
});

const { wajibAdmin, wajibAnggota, wajibSuperadmin } = await import("./penjaga");

const ADMIN = { id: 2, nama: "Admin Biasa", email: "admin@contoh.ac.id", peran: "admin" as const };
const SUPER = { id: 1, nama: "Super Admin", email: "super@contoh.ac.id", peran: "superadmin" as const };

beforeEach(() => {
  keadaan.idSesi = null;
  keadaan.baris = [];
});

describe("wajibAdmin / wajibSuperadmin", () => {
  it("tanpa cookie sesi: dialihkan ke /admin/masuk", async () => {
    await expect(wajibAdmin()).rejects.toThrow("ALIHKAN:/admin/masuk");
    await expect(wajibSuperadmin()).rejects.toThrow("ALIHKAN:/admin/masuk");
  });

  it("cookie ada tapi sesi tidak ditemukan/kedaluwarsa/akun nonaktif: dialihkan", async () => {
    keadaan.idSesi = "a".repeat(64);
    keadaan.baris = [];
    await expect(wajibAdmin()).rejects.toThrow("ALIHKAN:/admin/masuk");
  });

  it("admin biasa lolos wajibAdmin tapi mendapat 404 di bagian superadmin", async () => {
    keadaan.idSesi = "a".repeat(64);
    keadaan.baris = [ADMIN];
    await expect(wajibAdmin()).resolves.toEqual(ADMIN);
    await expect(wajibSuperadmin()).rejects.toThrow("TIDAK_DITEMUKAN");
  });

  it("superadmin lolos keduanya", async () => {
    keadaan.idSesi = "b".repeat(64);
    keadaan.baris = [SUPER];
    await expect(wajibAdmin()).resolves.toEqual(SUPER);
    await expect(wajibSuperadmin()).resolves.toEqual(SUPER);
  });
});

describe("wajibAnggota", () => {
  it("tanpa sesi anggota: dialihkan ke /masuk", async () => {
    await expect(wajibAnggota()).rejects.toThrow("ALIHKAN:/masuk");
    keadaan.idSesi = "c".repeat(64);
    await expect(wajibAnggota()).rejects.toThrow("ALIHKAN:/masuk");
  });

  it("anggota disetujui dengan sesi berlaku: lolos", async () => {
    keadaan.idSesi = "c".repeat(64);
    const a = { id: 7, nama: "Anindya Putri", email: "anindya@kampus.ac.id", nomorAnggota: "20261210001", disetujuiPada: new Date(), berlakuSampai: "2027-12-10" };
    keadaan.baris = [a];
    await expect(wajibAnggota()).resolves.toEqual(a);
  });
});

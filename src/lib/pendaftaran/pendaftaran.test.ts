import { describe, expect, it } from "vitest";
import { BIDANG_KAJIAN } from "@/lib/publik/konten";
import { BATAS_UNGGAH_BYTE } from "@/lib/unggah";
import { DRAF_KOSONG, langkahBolehDibuka, langkahLengkap, uraiDraf } from "./draf";
import {
  AREA_RISET_DAFTAR,
  batasUnggahEfektif,
  galatPerField,
  jenisDariMagic,
  jenisDariMime,
  langkahGalatPertama,
  normalkanTelepon,
  periksaTotalKiriman,
  periksaBerkas,
  PROFIL_MAKS,
  skemaDataDiri,
  skemaPendaftaran,
  skemaProfil,
} from "./skema";

const SAH = {
  email: " Anindya.Putri@Kampus.AC.id ",
  nama: "Anindya Putri, M.Kom.",
  institusi: "Universitas [Nama]",
  telepon: "0812-3456-7890",
  areaRiset: ["Pembelajaran mesin", "Visi komputer"],
  profilSingkat: "Dosen di [Prodi].",
  setuju: true as const,
  tampilDiDirektori: false,
};

describe("skema pendaftaran", () => {
  it("menerima isian sah dan menormalkannya", () => {
    const h = skemaPendaftaran.parse(SAH);
    expect(h.email).toBe("anindya.putri@kampus.ac.id");
    expect(h.telepon).toBe("081234567890");
    // urutan area mengikuti daftar resmi, bukan urutan klik
    expect(h.areaRiset).toEqual(["Visi komputer", "Pembelajaran mesin"]);
  });

  it("memberi pesan ramah per field", () => {
    const h = skemaDataDiri.safeParse({ email: "anindya.putri@kampus", nama: "", institusi: "U", telepon: "12345" });
    expect(h.success).toBe(false);
    if (h.success) return;
    const g = galatPerField(h.error);
    expect(g.email).toBe("Format email belum benar. Contoh: nama@institusi.ac.id");
    expect(g.nama).toBe("Nama lengkap wajib diisi.");
    expect(g.institusi).toBe("Asal institusi minimal 2 karakter.");
    expect(g.telepon).toMatch(/^No\. HP belum benar/);
    expect(langkahGalatPertama(g)).toBe(1);
  });

  it("menormalkan nomor HP Indonesia", () => {
    expect(normalkanTelepon("+62 812-3456-7890")).toBe("081234567890");
    expect(normalkanTelepon("62(812)34567890")).toBe("081234567890");
    expect(skemaDataDiri.shape.telepon.safeParse("0212345678").success).toBe(false); // bukan nomor HP
    expect(skemaDataDiri.shape.telepon.safeParse("08123").success).toBe(false);
  });

  it("area riset wajib minimal satu dan hanya dari daftar", () => {
    expect(skemaProfil.safeParse({ areaRiset: [] }).success).toBe(false);
    expect(skemaProfil.safeParse({ areaRiset: ["Astrologi"] }).success).toBe(false);
    expect(skemaProfil.parse({ areaRiset: ["Lainnya", "Lainnya"] }).areaRiset).toEqual(["Lainnya"]);
  });

  it("profil singkat opsional dengan batas karakter", () => {
    expect(skemaProfil.parse({ areaRiset: ["Biometrik"] }).profilSingkat).toBe("");
    expect(skemaProfil.safeParse({ areaRiset: ["Biometrik"], profilSingkat: "a".repeat(PROFIL_MAKS) }).success).toBe(true);
    const h = skemaProfil.safeParse({ areaRiset: ["Biometrik"], profilSingkat: "a".repeat(PROFIL_MAKS + 1) });
    expect(h.success).toBe(false);
  });

  it("persetujuan privasi wajib dicentang", () => {
    const h = skemaPendaftaran.safeParse({ ...SAH, setuju: false });
    expect(h.success).toBe(false);
    if (!h.success) {
      expect(galatPerField(h.error).setuju).toMatch(/Kebijakan privasi/);
      expect(langkahGalatPertama(galatPerField(h.error))).toBe(4);
    }
  });

  it("pilihan area sama dengan bidang kajian beranda + Lainnya", () => {
    expect([...AREA_RISET_DAFTAR]).toEqual([...BIDANG_KAJIAN.map((b) => b.judul), "Lainnya"]);
  });
});

describe("berkas", () => {
  const bytes = (...xs: number[]) => new Uint8Array([...xs, 0, 0, 0, 0, 0, 0, 0, 0]);

  it("mengenali jenis dari magic bytes, bukan dari nama", () => {
    expect(jenisDariMagic(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("jpg");
    expect(jenisDariMagic(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("png");
    expect(jenisDariMagic(new TextEncoder().encode("%PDF-1.7\n"))).toBe("pdf");
    expect(jenisDariMagic(new TextEncoder().encode("<html><script>"))).toBeNull();
    expect(jenisDariMagic(new Uint8Array([0xff, 0xd8]))).toBeNull();
    expect(jenisDariMime("image/jpeg")).toBe("jpg");
    expect(jenisDariMime("image/gif")).toBeNull();
  });

  it("memberi pesan ramah untuk jenis salah dan ukuran berlebih", () => {
    expect(periksaBerkas({ ukuran: 1000, jenis: "jpg" }, "foto")).toBeNull();
    expect(periksaBerkas({ ukuran: 1000, jenis: "pdf" }, "foto")).toBe("Jenis berkas foto tidak didukung. Gunakan JPG atau PNG.");
    expect(periksaBerkas({ ukuran: 1000, jenis: "pdf" }, "bukti")).toBeNull();
    expect(periksaBerkas({ ukuran: 1000, jenis: null }, "bukti")).toMatch(/JPG, PNG, atau PDF/);
    expect(periksaBerkas({ ukuran: BATAS_UNGGAH_BYTE + 1, jenis: "png" }, "bukti")).toBe(
      "Bukti pembayaran terlalu besar (5 MB). Maksimal 5 MB.",
    );
    expect(periksaBerkas(null, "foto")).toBe("Pilih foto untuk kartu anggota.");
    expect(periksaBerkas({ ukuran: 0, jenis: "jpg" }, "bukti")).toBe("Unggah bukti pembayaran.");
  });

  it("batas dari pengaturan tidak pernah melebihi batas keras", () => {
    expect(batasUnggahEfektif(2)).toBe(2 * 1024 * 1024);
    expect(batasUnggahEfektif(50)).toBe(BATAS_UNGGAH_BYTE);
    expect(batasUnggahEfektif(Number.NaN)).toBe(BATAS_UNGGAH_BYTE);
    expect(periksaBerkas({ ukuran: 3 * 1024 * 1024, jenis: "jpg" }, "foto", batasUnggahEfektif(2))).toMatch(/Maksimal 2 MB/);
  });
});

describe("draf sessionStorage", () => {
  it("mengurai draf rusak menjadi bawaan yang aman", () => {
    expect(uraiDraf(null)).toEqual(DRAF_KOSONG);
    expect(uraiDraf("{bukan json")).toEqual(DRAF_KOSONG);
    const d = uraiDraf(JSON.stringify({ langkah: 9, email: 42, areaRiset: ["Visi komputer", "<script>"], setuju: "ya" }));
    expect(d.langkah).toBe(1);
    expect(d.email).toBe("");
    expect(d.areaRiset).toEqual(["Visi komputer"]);
    expect(d.setuju).toBe(false);
  });

  it("muat ulang di langkah 4 tanpa berkas kembali ke langkah yang belum lengkap", () => {
    const d = { ...DRAF_KOSONG, ...SAH, langkah: 4 as const };
    expect(langkahLengkap(d, { foto: false, bukti: false })).toEqual({ 1: true, 2: false, 3: false });
    expect(langkahBolehDibuka(d, { foto: false, bukti: false })).toBe(2);
    expect(langkahBolehDibuka(d, { foto: true, bukti: false })).toBe(3);
    expect(langkahBolehDibuka(d, { foto: true, bukti: true })).toBe(4);
    expect(langkahBolehDibuka({ ...d, email: "salah" }, { foto: true, bukti: true })).toBe(1);
  });
});

describe("teks pendaftaran", async () => {
  const { namaSapaan, periodeBiaya } = await import("./teks");
  const { emailPendaftaranDiterima } = await import("@/emails/keanggotaan");
  it("mengambil nama sapaan tanpa gelar", () => {
    expect(namaSapaan("Anindya Putri, M.Kom.")).toBe("Anindya");
    expect(namaSapaan("Dr. Ir. Budi Santoso, M.T.")).toBe("Budi");
    expect(namaSapaan("Prof Rina")).toBe("Rina");
    expect(namaSapaan("Dr.")).toBe("Dr.");
  });
  it("email diterima memuat sapaan dan biaya dari pengaturan", () => {
    const e = emailPendaftaranDiterima({ nama: "Anindya Putri, M.Kom.", institusi: "Universitas [Nama]", biaya: 150000 });
    expect(e.subjek).toBe("Pendaftaran INAPR diterima");
    expect(e.teks).toContain("Halo, Anindya.");
    expect(e.teks).toContain("Rp150.000");
    expect(e.html).toContain("Rp150.000");
  });
  it("periode biaya mengikuti lama berlaku", () => {
    expect(periodeBiaya(12)).toBe("per tahun");
    expect(periodeBiaya(24)).toBe("per 2 tahun");
    expect(periodeBiaya(6)).toBe("per 6 bulan");
  });
});

describe("batas unggah untuk hosting serverless", () => {
  const MB = 1024 * 1024;
  it("batas keras server menurunkan pengaturan admin", () => {
    expect(batasUnggahEfektif(5, 4 * MB)).toBe(4 * MB);
    expect(batasUnggahEfektif(undefined, 4 * MB)).toBe(4 * MB);
    expect(batasUnggahEfektif(2, 4 * MB)).toBe(2 * MB);
    expect(batasUnggahEfektif(3, 10 * MB)).toBe(3 * MB);
    expect(batasUnggahEfektif(undefined, 10 * MB)).toBe(BATAS_UNGGAH_BYTE);
  });

  it("total foto + bukti di atas batas kiriman ditolak dengan sisa ruang untuk bukti", () => {
    expect(periksaTotalKiriman(4 * MB, 4 * MB, null)).toBeNull();
    expect(periksaTotalKiriman(1 * MB, 3 * MB, 4_300_000)).toBeNull();
    const pesan = periksaTotalKiriman(1 * MB, 3.9 * MB, 4_300_000);
    expect(pesan).toMatch(/terlalu besar/);
    expect(pesan).toMatch(/bukti paling besar 3,1 MB/);
  });
});

// Tes transaksi keputusan admin di MySQL sungguhan (DATABASE_URL_TEST, database *_test). Tanpa itu dilewati.
import { and, eq, inArray, like } from "drizzle-orm";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { buatDb, type Db } from "@/db";
import { anggota, counterNomor, logAudit, pembayaran, pengaturan, penggunaAdmin } from "@/db/schema";
import { simpanPengaturan } from "./pengaturan";
import { GagalKeputusan, pratinjauNomorAnggota, setujuiPendaftaran, terimaPembayaran, tolakPembayaran, tolakPendaftaran } from "./keputusan";

const urlTes = process.env.DATABASE_URL_TEST;
const EMAIL_UJI = "uji-keputusan-%@contoh.test";
const ADMIN_UJI = "uji.keputusan@contoh.test";
/** 10 Mar 2099 10.00 WIB. */
const SEKARANG = new Date("2099-03-10T03:00:00Z");

describe.skipIf(!urlTes)("keputusan admin di MySQL (DATABASE_URL_TEST)", () => {
  let db: Db;
  let tutup: () => Promise<void>;
  let adminId: number;
  let lamaBerlakuAsli: string | undefined;
  let urut = 0;

  async function bersihkan() {
    await db.delete(anggota).where(like(anggota.email, EMAIL_UJI));
    await db.delete(counterNomor).where(like(counterNomor.tanggal, "2099-03-%"));
    const [admin] = await db.select({ id: penggunaAdmin.id }).from(penggunaAdmin).where(eq(penggunaAdmin.email, ADMIN_UJI));
    if (admin) await db.delete(logAudit).where(eq(logAudit.pelakuId, admin.id));
  }

  /** Pendaftar `menunggu` + pembayaran pendaftaran `menunggu`. */
  async function buatPendaftar(opsi: { tanpaBayar?: boolean } = {}) {
    urut++;
    const [baru] = await db
      .insert(anggota)
      .values({
        email: `uji-keputusan-${urut}@contoh.test`,
        nama: `Pendaftar Uji ${urut}`,
        institusi: "Universitas Uji",
        telepon: "081234567890",
        areaRiset: ["Visi komputer"],
      })
      .$returningId();
    if (!opsi.tanpaBayar) await db.insert(pembayaran).values({ anggotaId: baru.id, jenis: "daftar", jumlah: 100000, status: "menunggu" });
    return baru.id;
  }

  /** Anggota disetujui dengan masa berlaku tertentu + pembayaran perpanjangan `menunggu`. */
  async function buatPerpanjangan(berlakuSampai: string) {
    urut++;
    const [baru] = await db
      .insert(anggota)
      .values({
        email: `uji-keputusan-${urut}@contoh.test`,
        nama: `Anggota Uji ${urut}`,
        institusi: "Universitas Uji",
        telepon: "081234567890",
        areaRiset: ["Visi komputer"],
        statusPendaftaran: "disetujui",
        nomorAnggota: `2098010${String(urut).padStart(4, "0")}`,
        berlakuSampai,
      })
      .$returningId();
    const [bayar] = await db.insert(pembayaran).values({ anggotaId: baru.id, jenis: "perpanjang", jumlah: 100000 }).$returningId();
    return { anggotaId: baru.id, pembayaranId: bayar.id };
  }

  const ambilAnggota = async (id: number) => (await db.select().from(anggota).where(eq(anggota.id, id)))[0];
  const ambilBayar = async (anggotaId: number) => db.select().from(pembayaran).where(eq(pembayaran.anggotaId, anggotaId));

  beforeAll(async () => {
    const namaDb = new URL(urlTes!).pathname.slice(1);
    if (!namaDb.endsWith("_test")) throw new Error(`DATABASE_URL_TEST harus menunjuk database *_test, bukan "${namaDb}"`);
    const koneksi = buatDb(urlTes!, 10);
    db = koneksi.db;
    tutup = () => koneksi.pool.promise().end();
    await migrate(db, { migrationsFolder: "drizzle" });
    await bersihkan();
    await db.insert(penggunaAdmin).ignore().values({ email: ADMIN_UJI, hashSandi: "-", nama: "Admin Uji", peran: "admin" });
    const [admin] = await db.select({ id: penggunaAdmin.id }).from(penggunaAdmin).where(eq(penggunaAdmin.email, ADMIN_UJI));
    adminId = admin.id;
    const [p] = await db.select({ nilai: pengaturan.nilai }).from(pengaturan).where(eq(pengaturan.kunci, "lama_berlaku_bulan"));
    lamaBerlakuAsli = p?.nilai;
  }, 60_000);

  beforeEach(async () => {
    await db.insert(pengaturan).values({ kunci: "lama_berlaku_bulan", nilai: "12" }).onDuplicateKeyUpdate({ set: { nilai: "12" } });
  });

  afterAll(async () => {
    if (!db) return;
    await bersihkan();
    if (lamaBerlakuAsli === undefined) await db.delete(pengaturan).where(eq(pengaturan.kunci, "lama_berlaku_bulan"));
    else await db.update(pengaturan).set({ nilai: lamaBerlakuAsli }).where(eq(pengaturan.kunci, "lama_berlaku_bulan"));
    await db.delete(penggunaAdmin).where(eq(penggunaAdmin.email, ADMIN_UJI));
    await tutup();
  });

  it("setujui: nomor TTTTBBHH001, berlaku 12 bulan, pembayaran diterima, audit tercatat", async () => {
    const id = await buatPendaftar();
    expect(await pratinjauNomorAnggota(db, SEKARANG)).toBe("20990310001");

    const hasil = await setujuiPendaftaran(db, { anggotaId: id, adminId, sekarang: SEKARANG });
    expect(hasil.nomorAnggota).toBe("20990310001");
    expect(hasil.berlakuSampai).toBe("2100-03-10");

    const a = await ambilAnggota(id);
    expect(a.statusPendaftaran).toBe("disetujui");
    expect(a.nomorAnggota).toBe("20990310001");
    expect(a.berlakuSampai).toBe("2100-03-10");
    expect(a.disetujuiPada?.toISOString()).toBe(SEKARANG.toISOString());
    expect(a.disetujuiOleh).toBe(adminId);

    const [bayar] = await ambilBayar(id);
    expect(bayar.status).toBe("diterima");
    expect(bayar.diperiksaOleh).toBe(adminId);

    const audit = await db.select().from(logAudit).where(and(eq(logAudit.pelakuId, adminId), eq(logAudit.objek, `anggota:${id}`)));
    expect(audit.map((x) => x.aksi)).toEqual(["pendaftaran.setujui"]);
    expect(audit[0].detail).toMatchObject({ nomorAnggota: "20990310001", berlakuSampai: "2100-03-10" });

    expect(await pratinjauNomorAnggota(db, SEKARANG)).toBe("20990310002");
  });

  it("iterasi berlanjut di hari yang sama dan tanggal mengikuti Asia/Jakarta", async () => {
    const a = await setujuiPendaftaran(db, { anggotaId: await buatPendaftar(), adminId, sekarang: SEKARANG });
    expect(a.nomorAnggota).toBe("20990310002");
    // 10 Mar 17.30 UTC = 11 Mar 00.30 WIB.
    const b = await setujuiPendaftaran(db, { anggotaId: await buatPendaftar(), adminId, sekarang: new Date("2099-03-10T17:30:00Z") });
    expect(b.nomorAnggota).toBe("20990311001");
    expect(b.berlakuSampai).toBe("2100-03-11");
  });

  it("lama berlaku diambil dari pengaturan", async () => {
    await db.update(pengaturan).set({ nilai: "6" }).where(eq(pengaturan.kunci, "lama_berlaku_bulan"));
    const hasil = await setujuiPendaftaran(db, { anggotaId: await buatPendaftar(), adminId, sekarang: new Date("2099-03-12T03:00:00Z") });
    expect(hasil.berlakuSampai).toBe("2099-09-12");
  });

  it("dua persetujuan bersamaan untuk pendaftaran yang sama: satu berhasil, nomor hanya terpakai sekali", async () => {
    const id = await buatPendaftar();
    const sekarang = new Date("2099-03-13T03:00:00Z");
    const hasil = await Promise.allSettled([
      setujuiPendaftaran(db, { anggotaId: id, adminId, sekarang }),
      setujuiPendaftaran(db, { anggotaId: id, adminId, sekarang }),
    ]);
    const berhasil = hasil.filter((h) => h.status === "fulfilled");
    const gagal = hasil.filter((h) => h.status === "rejected");
    expect(berhasil).toHaveLength(1);
    expect(gagal).toHaveLength(1);
    expect((gagal[0] as PromiseRejectedResult).reason).toBeInstanceOf(GagalKeputusan);
    expect(await pratinjauNomorAnggota(db, sekarang)).toBe("20990313002");
  });

  it("gagal di tengah (tanpa pembayaran menunggu): tidak ada yang berubah, nomor tidak terpakai", async () => {
    const id = await buatPendaftar({ tanpaBayar: true });
    const sekarang = new Date("2099-03-14T03:00:00Z");
    await expect(setujuiPendaftaran(db, { anggotaId: id, adminId, sekarang })).rejects.toBeInstanceOf(GagalKeputusan);
    const a = await ambilAnggota(id);
    expect(a.statusPendaftaran).toBe("menunggu");
    expect(a.nomorAnggota).toBeNull();
    expect(await pratinjauNomorAnggota(db, sekarang)).toBe("20990314001");
  });

  it("tolak: alasan wajib, status ditolak, pembayaran ditolak, tidak bisa disetujui sesudahnya", async () => {
    const id = await buatPendaftar();
    await expect(tolakPendaftaran(db, { anggotaId: id, adminId, alasan: "   " })).rejects.toBeInstanceOf(GagalKeputusan);
    await tolakPendaftaran(db, { anggotaId: id, adminId, alasan: " Bukti pembayaran tidak terbaca. " });
    const a = await ambilAnggota(id);
    expect(a.statusPendaftaran).toBe("ditolak");
    expect(a.alasanPenolakan).toBe("Bukti pembayaran tidak terbaca.");
    expect(a.nomorAnggota).toBeNull();
    const [bayar] = await ambilBayar(id);
    expect(bayar.status).toBe("ditolak");
    expect(bayar.catatan).toBe("Bukti pembayaran tidak terbaca.");
    await expect(setujuiPendaftaran(db, { anggotaId: id, adminId, sekarang: SEKARANG })).rejects.toThrow(/sudah diputuskan/);
  });

  it("terima perpanjangan: masih berlaku -> dari tanggal lama; sudah lewat -> dari hari persetujuan", async () => {
    const masih = await buatPerpanjangan("2099-05-01");
    const r1 = await terimaPembayaran(db, { pembayaranId: masih.pembayaranId, adminId, sekarang: SEKARANG });
    expect(r1.berlakuSampaiBaru).toBe("2100-05-01");
    expect((await ambilAnggota(masih.anggotaId)).berlakuSampai).toBe("2100-05-01");
    expect((await ambilBayar(masih.anggotaId))[0].status).toBe("diterima");
    await expect(terimaPembayaran(db, { pembayaranId: masih.pembayaranId, adminId, sekarang: SEKARANG })).rejects.toThrow(/sudah diperiksa/);

    const lewat = await buatPerpanjangan("2099-01-01");
    const r2 = await terimaPembayaran(db, { pembayaranId: lewat.pembayaranId, adminId, sekarang: SEKARANG });
    expect(r2.berlakuSampaiBaru).toBe("2100-03-10");
  });

  it("tolak perpanjangan tidak mengubah masa berlaku; pembayaran pendaftaran tidak bisa diterima lewat invoice", async () => {
    const p = await buatPerpanjangan("2099-05-01");
    await tolakPembayaran(db, { pembayaranId: p.pembayaranId, adminId, alasan: "Nominal kurang." });
    expect((await ambilAnggota(p.anggotaId)).berlakuSampai).toBe("2099-05-01");
    const [bayar] = await ambilBayar(p.anggotaId);
    expect(bayar.status).toBe("ditolak");

    const id = await buatPendaftar();
    const [daftar] = await ambilBayar(id);
    await expect(terimaPembayaran(db, { pembayaranId: daftar.id, adminId, sekarang: SEKARANG })).rejects.toThrow(/Periksa pendaftaran/);
    const audit = await db
      .select({ aksi: logAudit.aksi })
      .from(logAudit)
      .where(and(eq(logAudit.pelakuId, adminId), inArray(logAudit.aksi, ["pembayaran.terima", "pembayaran.tolak"])));
    expect(audit.length).toBeGreaterThanOrEqual(3);
  });
  it("perubahan pengaturan langsung dipakai persetujuan berikutnya (B4 -> B2)", async () => {
    const hari = new Date("2099-03-20T03:00:00Z");
    const berubah = await simpanPengaturan(db, { adminId, nilai: { lama_berlaku_bulan: 24 } });
    expect(berubah).toEqual(["lama_berlaku_bulan"]);
    const audit = await db
      .select()
      .from(logAudit)
      .where(and(eq(logAudit.pelakuId, adminId), eq(logAudit.objek, "pengaturan:lama_berlaku_bulan")));
    expect(audit.at(-1)?.detail).toMatchObject({ kunci: "lama_berlaku_bulan", dari: "12", ke: "24" });
    // Menyimpan nilai yang sama tidak menulis audit lagi.
    expect(await simpanPengaturan(db, { adminId, nilai: { lama_berlaku_bulan: 24 } })).toEqual([]);

    const a = await setujuiPendaftaran(db, { anggotaId: await buatPendaftar(), adminId, sekarang: hari });
    expect(a.berlakuSampai).toBe("2101-03-20");

    await simpanPengaturan(db, { adminId, nilai: { lama_berlaku_bulan: 6 } });
    const b = await setujuiPendaftaran(db, { anggotaId: await buatPendaftar(), adminId, sekarang: hari });
    expect(b.berlakuSampai).toBe("2099-09-20");
  });
});

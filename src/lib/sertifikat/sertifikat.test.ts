// Tes MySQL daftar webinar, kehadiran, klaim, dan penerbitan sertifikat (DATABASE_URL_TEST, database *_test):
// tiga kasus galat klaim, keunikan kode (termasuk bentrok), aturan kehadiran, dan pengenalan anggota saat daftar.
// Tanpa DATABASE_URL_TEST dilewati.
import { eq, inArray, like } from "drizzle-orm";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { PDFDocument } from "pdf-lib";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { buatDb, type Db } from "@/db";
import { anggota, kegiatan, logAudit, pendaftarKegiatan, penggunaAdmin, sertifikat } from "@/db/schema";
import { GagalKeputusan } from "@/lib/admin/keputusan";
import { skemaDaftarWebinar } from "./aturan";
import {
  bukaTokenUnduh,
  buatTokenUnduh,
  cekKartu,
  daftarWebinar,
  dataKehadiran,
  GagalDaftar,
  kegiatanBisaDiklaim,
  klaimSertifikat,
  kodeKartu,
  pdfKartu,
  pdfSertifikat,
  sertifikatDenganKode,
  tandaiKehadiran,
  terbitkanUntukYangHadir,
} from "./layanan";

const urlTes = process.env.DATABASE_URL_TEST;
const DOMAIN = "uji-sert.test";
const JUDUL = "Uji Sertifikat";
const SEKARANG = new Date("2026-12-18T05:00:00Z");

describe.skipIf(!urlTes)("daftar webinar, kehadiran, dan klaim sertifikat di MySQL (DATABASE_URL_TEST)", () => {
  let db: Db;
  let tutup: () => Promise<void>;
  let admin: number;
  /** Webinar yang sudah berlangsung (bisa diklaim). */
  let lalu: { id: number; slug: string };

  const email = (n: string) => `${n}@${DOMAIN}`;

  async function bersihkan() {
    const ids = (await db.select({ id: penggunaAdmin.id }).from(penggunaAdmin).where(like(penggunaAdmin.email, `%@${DOMAIN}`))).map((x) => x.id);
    if (ids.length) await db.delete(logAudit).where(inArray(logAudit.pelakuId, ids));
    await db.delete(logAudit).where(like(logAudit.objek, "sertifikat:SERT-%"));
    await db.delete(kegiatan).where(like(kegiatan.judul, `${JUDUL}%`)); // pendaftar + sertifikat ikut terhapus (cascade)
    await db.delete(anggota).where(like(anggota.email, `%@${DOMAIN}`));
    await db.delete(penggunaAdmin).where(like(penggunaAdmin.email, `%@${DOMAIN}`));
  }

  async function buatKegiatan(slug: string, a: { mulai: Date; kuota?: number | null; sertifikatAktif?: boolean; jenis?: "webinar" | "seminar" }) {
    const [r] = await db
      .insert(kegiatan)
      .values({
        slug,
        judul: `${JUDUL} ${slug}`,
        jenis: a.jenis ?? "webinar",
        mulai: a.mulai,
        status: "terbit",
        kuota: a.kuota ?? null,
        sertifikatAktif: a.sertifikatAktif ?? true,
        lokasiAtauTautan: "https://zoom.us/j/123",
      })
      .$returningId();
    return { id: r!.id, slug };
  }

  async function buatAnggota(n: string, a: { status?: "menunggu" | "disetujui" | "ditolak"; berlaku?: string | null; nomor?: string | null }) {
    const [r] = await db
      .insert(anggota)
      .values({
        email: email(n),
        nama: `Anggota ${n}`,
        institusi: "Universitas Uji",
        telepon: "081234567890",
        areaRiset: ["Visi komputer"],
        statusPendaftaran: a.status ?? "disetujui",
        nomorAnggota: a.nomor ?? null,
        berlakuSampai: a.berlaku ?? null,
      })
      .$returningId();
    return r!.id;
  }

  const isian = (n: string) =>
    skemaDaftarWebinar.parse({ email: email(n).toUpperCase(), nama: `Peserta ${n}`, institusi: "Kampus Uji", telepon: "0812-0000-1111", telegram: "belum" });

  async function daftarHadir(slug: string, n: string, hadir: boolean) {
    const r = await daftarWebinar(db, { slug, isian: isian(n), sekarang: new Date("2026-12-01T00:00:00Z") });
    if (hadir) await tandaiKehadiran(db, { kegiatanId: r.kegiatan.id, pendaftarIds: [r.pendaftarId], hadir: true, adminId: admin, sekarang: SEKARANG });
    return r;
  }

  beforeAll(async () => {
    const namaDb = new URL(urlTes!).pathname.slice(1);
    if (!namaDb.endsWith("_test")) throw new Error(`DATABASE_URL_TEST harus menunjuk database *_test, bukan "${namaDb}"`);
    const koneksi = buatDb(urlTes!, 10);
    db = koneksi.db;
    tutup = () => koneksi.pool.promise().end();
    await migrate(db, { migrationsFolder: "drizzle" });
    await bersihkan();
    const [a] = await db.insert(penggunaAdmin).values({ email: email("admin"), hashSandi: "-", nama: "Uji admin", peran: "admin" }).$returningId();
    admin = a!.id;
    lalu = await buatKegiatan("uji-sert-lalu", { mulai: new Date("2026-12-10T06:30:00Z") });
    await buatAnggota("aktif", { nomor: "20990101001", berlaku: "2027-12-10" });
    await buatAnggota("lewat", { nomor: "20990101002", berlaku: "2026-12-17" });
    await buatAnggota("menunggu", { status: "menunggu" });
    await buatAnggota("aktif2", { nomor: "20990101003", berlaku: "2027-01-01" });
    await buatAnggota("aktif3", { nomor: "20990101004", berlaku: "2027-01-01" });
  }, 60_000);

  afterAll(async () => {
    if (!db) return;
    await bersihkan();
    await tutup();
  });

  it("daftar webinar: email anggota aktif dikenali (huruf besar dinormalkan), umum tetap bisa daftar, data lama tidak ditimpa", async () => {
    const r = await daftarWebinar(db, { slug: lalu.slug, isian: isian("aktif"), sekarang: new Date("2026-12-01T00:00:00Z") });
    expect(r.status).toBe("baru");
    expect(r.anggota).toEqual({ nomor: "20990101001", berlakuSampai: "2027-12-10" });
    const [p] = await db.select().from(pendaftarKegiatan).where(eq(pendaftarKegiatan.id, r.pendaftarId));
    expect(p).toMatchObject({ email: email("aktif"), institusi: "Kampus Uji", telepon: "081200001111", sudahTelegram: false, hadir: false });
    expect(p?.anggotaId).not.toBeNull();

    const umum = await daftarWebinar(db, { slug: lalu.slug, isian: isian("umum"), sekarang: new Date("2026-12-01T00:00:00Z") });
    expect(umum.anggota).toBeNull();
    const menunggu = await daftarWebinar(db, { slug: lalu.slug, isian: isian("menunggu"), sekarang: new Date("2026-12-01T00:00:00Z") });
    expect(menunggu.anggota).toBeNull();

    const ulang = await daftarWebinar(db, { slug: lalu.slug, isian: { ...isian("aktif"), nama: "Nama Pengganti" }, sekarang: new Date("2026-12-02T00:00:00Z") });
    expect(ulang).toMatchObject({ status: "sudah", pendaftarId: r.pendaftarId });
    const [tetap] = await db.select({ nama: pendaftarKegiatan.nama }).from(pendaftarKegiatan).where(eq(pendaftarKegiatan.id, r.pendaftarId));
    expect(tetap?.nama).toBe("Peserta aktif");
  });

  it("daftar webinar: kuota, kegiatan selesai, dan bukan webinar ditolak", async () => {
    const penuh = await buatKegiatan("uji-sert-kuota", { mulai: new Date("2099-01-01T03:00:00Z"), kuota: 1 });
    await daftarWebinar(db, { slug: penuh.slug, isian: isian("k1"), sekarang: SEKARANG });
    await expect(daftarWebinar(db, { slug: penuh.slug, isian: isian("k2"), sekarang: SEKARANG })).rejects.toThrow("Kuota peserta");
    await expect(daftarWebinar(db, { slug: lalu.slug, isian: isian("telat"), sekarang: SEKARANG })).rejects.toBeInstanceOf(GagalDaftar);
    const seminar = await buatKegiatan("uji-sert-seminar", { mulai: new Date("2099-01-01T03:00:00Z"), jenis: "seminar" });
    await expect(daftarWebinar(db, { slug: seminar.slug, isian: isian("s1"), sekarang: SEKARANG })).rejects.toThrow("Webinar tidak ditemukan");
  });

  it("klaim galat 1: bukan anggota (tidak terdaftar sebagai anggota / masih menunggu), walau hadir", async () => {
    await tandaiKehadiran(db, {
      kegiatanId: lalu.id,
      pendaftarIds: (await db.select({ id: pendaftarKegiatan.id }).from(pendaftarKegiatan).where(eq(pendaftarKegiatan.kegiatanId, lalu.id))).map((x) => x.id),
      hadir: true,
      adminId: admin,
      sekarang: SEKARANG,
    });
    expect(await klaimSertifikat(db, { email: email("umum"), kegiatanId: lalu.id, sekarang: SEKARANG })).toEqual({ hasil: "bukan-anggota" });
    expect(await klaimSertifikat(db, { email: email("menunggu"), kegiatanId: lalu.id, sekarang: SEKARANG })).toEqual({ hasil: "bukan-anggota" });
    expect(await db.select().from(sertifikat).innerJoin(pendaftarKegiatan, eq(pendaftarKegiatan.id, sertifikat.pendaftarKegiatanId)).where(eq(pendaftarKegiatan.kegiatanId, lalu.id))).toEqual([]);
  });

  it("klaim: anggota yang masa berlakunya lewat tidak berhak (kedaluwarsa)", async () => {
    const r = await daftarHadir(lalu.slug, "lewat", true);
    // Saat mendaftar (1 Des) masih aktif; saat klaim (18 Des) masa berlakunya sudah lewat. Hak diperiksa saat klaim.
    expect(r.anggota?.nomor).toBe("20990101002");
    expect(await klaimSertifikat(db, { email: email("lewat"), kegiatanId: lalu.id, sekarang: SEKARANG })).toEqual({ hasil: "kedaluwarsa" });
  });

  it("klaim galat 2: anggota aktif yang belum ditandai hadir, atau tidak mendaftar", async () => {
    await daftarHadir(lalu.slug, "aktif2", false);
    expect(await klaimSertifikat(db, { email: email("aktif2"), kegiatanId: lalu.id, sekarang: SEKARANG })).toEqual({ hasil: "belum-hadir" });
    expect(await klaimSertifikat(db, { email: email("aktif3"), kegiatanId: lalu.id, sekarang: SEKARANG })).toEqual({ hasil: "belum-hadir" });
  });

  it("klaim berhasil lalu galat 3: sertifikat sudah terbit (kode tidak berganti, tidak ada baris kedua)", async () => {
    const h = await klaimSertifikat(db, { email: email("AKTIF"), kegiatanId: lalu.id, sekarang: SEKARANG });
    expect(h.hasil).toBe("terbit");
    if (h.hasil !== "terbit") return;
    expect(h.kode).toMatch(/^SERT-[0-9A-HJKMNP-TV-Z]{10}$/);
    expect(h.nama).toBe("Anggota aktif");

    const lagi = await klaimSertifikat(db, { email: email("aktif"), kegiatanId: lalu.id, sekarang: SEKARANG });
    expect(lagi).toMatchObject({ hasil: "sudah-terbit", kode: h.kode });
    const semua = await db.select().from(sertifikat).where(eq(sertifikat.kode, h.kode));
    expect(semua).toHaveLength(1);

    const [audit] = await db.select().from(logAudit).where(eq(logAudit.objek, `sertifikat:${h.kode}`));
    expect(audit).toMatchObject({ aksi: "sertifikat.klaim", pelakuId: null });

    // Kehadiran pemegang sertifikat tidak bisa dibatalkan.
    const [p] = await db.select({ id: pendaftarKegiatan.id }).from(pendaftarKegiatan).where(eq(pendaftarKegiatan.email, email("aktif")));
    await expect(tandaiKehadiran(db, { kegiatanId: lalu.id, pendaftarIds: [p!.id], hadir: false, adminId: admin })).rejects.toBeInstanceOf(GagalKeputusan);

    // Verifikasi (H3) dan PDF.
    const d = await sertifikatDenganKode(db, h.kode);
    expect(d).toMatchObject({ nama: "Anggota aktif", nomorAnggota: "20990101001", judulKegiatan: `${JUDUL} uji-sert-lalu` });
    expect(await sertifikatDenganKode(db, "SERT-0000000000")).toBeNull();
    const pdf = await PDFDocument.load(await pdfSertifikat(db, d!));
    expect(pdf.getPageCount()).toBe(1);
    expect(pdf.getTitle()).toBe(`Sertifikat ${h.kode}`);
  });

  it("keunikan kode: kode yang bentrok diulang dengan kode lain", async () => {
    const r = await daftarHadir(lalu.slug, "aktif3", true);
    const [ada] = await db.select({ kode: sertifikat.kode }).from(sertifikat).limit(1);
    const urutan = [ada!.kode, ada!.kode, "SERT-ZZZZZZZZZY"];
    const h = await klaimSertifikat(db, { email: email("aktif3"), kegiatanId: lalu.id, sekarang: SEKARANG, acak: () => urutan.shift()! });
    expect(h).toMatchObject({ hasil: "terbit", kode: "SERT-ZZZZZZZZZY" });
    expect(urutan).toEqual([]);
    expect(r.pendaftarId).toBeGreaterThan(0);
  });

  it("terbitkan untuk yang hadir (B3): hanya anggota aktif yang hadir dan belum punya sertifikat; status B3", async () => {
    // aktif2 belum hadir -> tandai hadir lalu terbitkan massal.
    const [p] = await db.select({ id: pendaftarKegiatan.id }).from(pendaftarKegiatan).where(eq(pendaftarKegiatan.email, email("aktif2")));
    const sebelum = await dataKehadiran(db, lalu.id, SEKARANG);
    expect(sebelum!.peserta.find((x) => x.id === p!.id)?.statusSertifikat).toBe("tidak-berhak");
    await tandaiKehadiran(db, { kegiatanId: lalu.id, pendaftarIds: [p!.id], hadir: true, adminId: admin, sekarang: SEKARANG });
    const tengah = await dataKehadiran(db, lalu.id, SEKARANG);
    expect(tengah!.peserta.find((x) => x.id === p!.id)?.statusSertifikat).toBe("menunggu");

    const terbit = await terbitkanUntukYangHadir(db, { kegiatanId: lalu.id, adminId: admin, sekarang: SEKARANG });
    expect(terbit.map((t) => t.email)).toEqual([email("aktif2")]);
    expect(await terbitkanUntukYangHadir(db, { kegiatanId: lalu.id, adminId: admin, sekarang: SEKARANG })).toEqual([]);

    const akhir = await dataKehadiran(db, lalu.id, SEKARANG);
    const status = Object.fromEntries(akhir!.peserta.map((x) => [x.email, x.statusSertifikat]));
    expect(status).toEqual({
      [email("aktif")]: "terbit",
      [email("aktif2")]: "terbit",
      [email("aktif3")]: "terbit",
      [email("lewat")]: "tidak-berhak",
      [email("menunggu")]: "tidak-berhak",
      [email("umum")]: "tidak-berhak",
    });
    const kode = new Set(akhir!.peserta.map((x) => x.kodeSertifikat).filter(Boolean));
    expect(kode.size).toBe(3);
  });

  it("pilihan klaim: hanya webinar terbit bersertifikat yang sudah dimulai", async () => {
    const tanpa = await buatKegiatan("uji-sert-tanpa", { mulai: new Date("2026-12-11T03:00:00Z"), sertifikatAktif: false });
    const ids = (await kegiatanBisaDiklaim(db, SEKARANG)).map((k) => k.id);
    expect(ids).toContain(lalu.id);
    expect(ids).not.toContain(tanpa.id);
    await expect(klaimSertifikat(db, { email: email("aktif"), kegiatanId: tanpa.id, sekarang: SEKARANG })).rejects.toBeInstanceOf(GagalKeputusan);
  });

  it("kartu anggota: kode QR dibuat sekali, cek kartu, PDF tanpa foto", async () => {
    const [a] = await db.select({ id: anggota.id }).from(anggota).where(eq(anggota.email, email("aktif")));
    const k1 = await kodeKartu(db, a!.id);
    expect(k1).toMatch(/^[0-9A-HJKMNP-TV-Z]{10}$/);
    expect(await kodeKartu(db, a!.id)).toBe(k1);
    expect(await cekKartu(db, k1, SEKARANG)).toMatchObject({ nama: "Anggota aktif", nomorAnggota: "20990101001", aktif: true });
    expect(await cekKartu(db, "0000000000", SEKARANG)).toBeNull();
    const kartu = await pdfKartu(db, a!.id);
    expect(kartu?.nomor).toBe("20990101001");
    expect((await PDFDocument.load(kartu!.pdf)).getPageCount()).toBe(1);
    const [m] = await db.select({ id: anggota.id }).from(anggota).where(eq(anggota.email, email("menunggu")));
    expect(await pdfKartu(db, m!.id)).toBeNull();
  });

  it("token unduh: sah satu jam, rusak atau kedaluwarsa ditolak", () => {
    const t = buatTokenUnduh("SERT-7K2M9QXA4B", SEKARANG);
    expect(bukaTokenUnduh(t, new Date(SEKARANG.getTime() + 59 * 60_000))).toBe("SERT-7K2M9QXA4B");
    expect(bukaTokenUnduh(t, new Date(SEKARANG.getTime() + 61 * 60_000))).toBeNull();
    expect(bukaTokenUnduh(t.replace("SERT-7K2M", "SERT-7K2N"), SEKARANG)).toBeNull();
    expect(bukaTokenUnduh(null, SEKARANG)).toBeNull();
  });
});

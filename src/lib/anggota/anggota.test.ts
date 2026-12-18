// Tes MySQL area anggota dan pengingat (DATABASE_URL_TEST, database *_test): pemilihan penerima pengingat,
// idempotensi (dua panggilan berurutan dan bersamaan), kegagalan kirim yang dicoba ulang, periode baru setelah
// perpanjangan, pengajuan perpanjangan (H4) sampai diterima admin, dan data H2 yang hanya milik sendiri.
// Tanggal dibuat di tahun 2098 supaya tidak bersinggungan dengan data tes lain di database yang sama.
import { and, eq, inArray, like } from "drizzle-orm";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { buatDb, type Db } from "@/db";
import { anggota, kegiatan, logAudit, pembayaran, pendaftarKegiatan, pengingatTerkirim, penggunaAdmin } from "@/db/schema";
import { terimaPembayaran } from "@/lib/admin/keputusan";
import { hitungPerpanjangan } from "@/lib/domain/keanggotaan";
import { tambahHari, tanggalJakarta } from "@/lib/domain/tanggal";
import { bacaAturanKeanggotaan } from "@/lib/pengaturan-db";
import { ajukanPerpanjangan, GagalPerpanjang, riwayatWebinar, ringkasanAkun } from "./layanan";
import { jalankanPengingat, type PengirimPengingat } from "./pengingat";

const urlTes = process.env.DATABASE_URL_TEST;
const DOMAIN = "uji-anggota.test";
const JUDUL = "Uji Anggota";
// 1 Juni 2098 10.00 WIB.
const SEKARANG = new Date("2098-06-01T03:00:00Z");
const HARI_INI = tanggalJakarta(SEKARANG);

describe.skipIf(!urlTes)("pengingat dan perpanjangan di MySQL (DATABASE_URL_TEST)", () => {
  let db: Db;
  let tutup: () => Promise<void>;
  let admin: number;
  let ambang: number;
  let urut = 0;
  const id: Record<string, number> = {};

  const email = (n: string) => `${n}@${DOMAIN}`;

  async function bersihkan() {
    const admins = (await db.select({ id: penggunaAdmin.id }).from(penggunaAdmin).where(like(penggunaAdmin.email, `%@${DOMAIN}`))).map((x) => x.id);
    if (admins.length) await db.delete(logAudit).where(inArray(logAudit.pelakuId, admins));
    await db.delete(logAudit).where(eq(logAudit.objek, "cron:pengingat"));
    await db.delete(kegiatan).where(like(kegiatan.judul, `${JUDUL}%`));
    await db.delete(anggota).where(like(anggota.email, `%@${DOMAIN}`)); // pembayaran + pengingat ikut (cascade)
    await db.delete(penggunaAdmin).where(like(penggunaAdmin.email, `%@${DOMAIN}`));
  }

  async function buatAnggota(n: string, a: { berlaku: string | null; status?: "menunggu" | "disetujui" }) {
    urut++;
    const [r] = await db
      .insert(anggota)
      .values({
        email: email(n),
        nama: `Anggota ${n}`,
        institusi: "Universitas Uji",
        telepon: "081234567890",
        areaRiset: ["Visi komputer"],
        statusPendaftaran: a.status ?? "disetujui",
        nomorAnggota: a.status === "menunggu" ? null : `2098060${String(urut).padStart(4, "0")}`,
        disetujuiPada: a.status === "menunggu" ? null : new Date("2097-06-01T03:00:00Z"),
        berlakuSampai: a.berlaku,
      })
      .$returningId();
    id[n] = r!.id;
    return r!.id;
  }

  /** Pengirim palsu: mencatat email ke domain uji; `gagalUntuk` melempar sekali untuk anggota tertentu. */
  function pengirim(gagalUntuk: Set<number> = new Set()) {
    const terkirim: Array<{ ke: string; jenis: string; subjek: string; teks: string }> = [];
    const kirim: PengirimPengingat = async (p, isi) => {
      if (gagalUntuk.has(p.anggotaId)) {
        gagalUntuk.delete(p.anggotaId);
        throw new Error("SMTP mati (uji)");
      }
      if (p.email.endsWith(`@${DOMAIN}`)) terkirim.push({ ke: p.email, jenis: p.jenis, subjek: isi.subjek, teks: isi.teks });
    };
    return { kirim, terkirim };
  }

  const catatan = async (n: string) =>
    (await db.select({ jenis: pengingatTerkirim.jenis, berlaku: pengingatTerkirim.berlakuSampai }).from(pengingatTerkirim).where(eq(pengingatTerkirim.anggotaId, id[n]!))).map(
      (r) => `${r.jenis}@${r.berlaku}`,
    );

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
    ambang = (await bacaAturanKeanggotaan(db)).ambangSegeraBerakhirHari;
  }, 60_000);

  afterAll(async () => {
    if (!db) return;
    await bersihkan();
    await tutup();
  });

  describe("pengingat masa berlaku", () => {
    beforeEach(async () => {
      await db.delete(anggota).where(like(anggota.email, `%@${DOMAIN}`));
      await db.delete(logAudit).where(eq(logAudit.objek, "cron:pengingat"));
      await buatAnggota("tepat-ambang", { berlaku: tambahHari(HARI_INI, ambang) }); // H-30
      await buatAnggota("lima-hari", { berlaku: tambahHari(HARI_INI, 5) }); // H-7
      await buatAnggota("hari-terakhir", { berlaku: HARI_INI }); // H-7, sisa 0
      await buatAnggota("masih-jauh", { berlaku: tambahHari(HARI_INI, ambang + 3) });
      await buatAnggota("kedaluwarsa", { berlaku: tambahHari(HARI_INI, -1) });
      await buatAnggota("menunggu", { berlaku: null, status: "menunggu" });
      await buatAnggota("sedang-diperiksa", { berlaku: tambahHari(HARI_INI, 4) });
      await db.insert(pembayaran).values({ anggotaId: id["sedang-diperiksa"]!, jenis: "perpanjang", jumlah: 100000, status: "menunggu" });
    });

    it("memilih penerima yang jatuh tempo saja, dengan subjek '[N] hari lagi'", async () => {
      expect(ambang).toBeGreaterThan(7); // pengaturan bawaan 30
      const p = pengirim();
      const hasil = await jalankanPengingat(db, { sekarang: SEKARANG, kirim: p.kirim });
      expect(p.terkirim.map((t) => [t.ke, t.jenis]).sort()).toEqual(
        [
          [email("hari-terakhir"), "h-7"],
          [email("lima-hari"), "h-7"],
          [email("tepat-ambang"), `h-${ambang}`],
        ].sort(),
      );
      expect(p.terkirim.find((t) => t.ke === email("lima-hari"))?.subjek).toBe("Keanggotaan INAPR berakhir 5 hari lagi");
      expect(p.terkirim.find((t) => t.ke === email("hari-terakhir"))?.subjek).toBe("Keanggotaan INAPR berakhir hari ini");
      expect(p.terkirim.find((t) => t.ke === email("tepat-ambang"))?.teks).toContain("Nomor anggota 2098060");
      expect(hasil.dikirim).toBeGreaterThanOrEqual(3);
      expect(hasil.gagal).toBe(0);
      expect(hasil.status.segera_berakhir).toBeGreaterThanOrEqual(4);
      expect(await catatan("lima-hari")).toEqual([`h-7@${tambahHari(HARI_INI, 5)}`]);
      expect(await catatan("masih-jauh")).toEqual([]);
      expect(await catatan("kedaluwarsa")).toEqual([]);
      expect(await catatan("sedang-diperiksa")).toEqual([]);
      const [audit] = await db.select({ pelaku: logAudit.pelakuId, aksi: logAudit.aksi }).from(logAudit).where(eq(logAudit.objek, "cron:pengingat"));
      expect(audit).toEqual({ pelaku: null, aksi: "anggota.pengingat" });
    });

    it("idempoten: panggilan kedua (dan hari berikutnya) tidak mengirim ulang", async () => {
      const p1 = pengirim();
      await jalankanPengingat(db, { sekarang: SEKARANG, kirim: p1.kirim });
      expect(p1.terkirim).toHaveLength(3);
      const p2 = pengirim();
      const kedua = await jalankanPengingat(db, { sekarang: SEKARANG, kirim: p2.kirim });
      expect(p2.terkirim).toEqual([]);
      expect(kedua.dikirim).toBe(0);
      // Esok hari "tepat-ambang" sisa ambang-1: masih jendela h-30 yang sudah terkirim, jadi tetap diam.
      const p3 = pengirim();
      await jalankanPengingat(db, { sekarang: new Date(SEKARANG.getTime() + 86_400_000), kirim: p3.kirim });
      expect(p3.terkirim.filter((t) => t.ke === email("tepat-ambang"))).toEqual([]);
    });

    it("idempoten untuk panggilan bersamaan: setiap pengingat hanya terkirim sekali", async () => {
      const p = pengirim();
      const hasil = await Promise.all([1, 2, 3].map(() => jalankanPengingat(db, { sekarang: SEKARANG, kirim: p.kirim })));
      expect(p.terkirim).toHaveLength(3);
      expect(new Set(p.terkirim.map((t) => t.ke)).size).toBe(3);
      expect(hasil.reduce((s, h) => s + h.gagal, 0)).toBe(0);
      expect(await catatan("tepat-ambang")).toHaveLength(1);
    });

    it("email gagal: catatan dihapus lalu terkirim pada panggilan berikutnya", async () => {
      const p1 = pengirim(new Set([id["lima-hari"]!]));
      const pertama = await jalankanPengingat(db, { sekarang: SEKARANG, kirim: p1.kirim });
      expect(pertama.gagal).toBe(1);
      expect(await catatan("lima-hari")).toEqual([]);
      const p2 = pengirim();
      await jalankanPengingat(db, { sekarang: SEKARANG, kirim: p2.kirim });
      expect(p2.terkirim.map((t) => t.ke)).toEqual([email("lima-hari")]);
      expect(await catatan("lima-hari")).toHaveLength(1);
    });

    it("h-7 tetap terkirim setelah h-30, lalu berhenti", async () => {
      const p1 = pengirim();
      await jalankanPengingat(db, { sekarang: SEKARANG, kirim: p1.kirim });
      // Maju ke 5 hari sebelum berakhir untuk "tepat-ambang".
      const nanti = new Date(SEKARANG.getTime() + (ambang - 5) * 86_400_000);
      const p2 = pengirim();
      await jalankanPengingat(db, { sekarang: nanti, kirim: p2.kirim });
      expect(p2.terkirim.filter((t) => t.ke === email("tepat-ambang")).map((t) => t.jenis)).toEqual(["h-7"]);
      const p3 = pengirim();
      await jalankanPengingat(db, { sekarang: nanti, kirim: p3.kirim });
      expect(p3.terkirim).toEqual([]);
      expect((await catatan("tepat-ambang")).sort()).toEqual([`h-${ambang}@${tambahHari(HARI_INI, ambang)}`, `h-7@${tambahHari(HARI_INI, ambang)}`].sort());
    });
  });

  describe("perpanjangan (H4) dan data halaman anggota (H2)", () => {
    beforeAll(async () => {
      await db.delete(anggota).where(like(anggota.email, `%@${DOMAIN}`));
      await buatAnggota("perpanjang", { berlaku: tambahHari(HARI_INI, 10) });
      await buatAnggota("aktif", { berlaku: tambahHari(HARI_INI, ambang + 60) });
      await buatAnggota("lain", { berlaku: tambahHari(HARI_INI, 100) });
      await buatAnggota("calon", { berlaku: null, status: "menunggu" });
    });

    it("hanya status segera berakhir/kedaluwarsa yang bisa mengajukan, dan hanya satu yang menunggu", async () => {
      await expect(ajukanPerpanjangan(db, { anggotaId: id.aktif!, buktiPath: "bukti/uji.pdf", sekarang: SEKARANG })).rejects.toThrow(GagalPerpanjang);
      await expect(ajukanPerpanjangan(db, { anggotaId: id.calon!, buktiPath: "bukti/uji.pdf", sekarang: SEKARANG })).rejects.toThrow(GagalPerpanjang);

      const r = await ajukanPerpanjangan(db, { anggotaId: id.perpanjang!, buktiPath: "bukti/uji.pdf", sekarang: SEKARANG });
      const [b] = await db.select().from(pembayaran).where(eq(pembayaran.id, r.pembayaranId));
      expect(b).toMatchObject({ jenis: "perpanjang", status: "menunggu", buktiPath: "bukti/uji.pdf", jumlah: (await bacaAturanKeanggotaan(db)).biaya });
      await expect(ajukanPerpanjangan(db, { anggotaId: id.perpanjang!, buktiPath: "bukti/uji2.pdf", sekarang: SEKARANG })).rejects.toThrow(/sedang diperiksa/);

      const ringkas = await ringkasanAkun(db, id.perpanjang!, SEKARANG);
      expect(ringkas?.status).toBe("segera_berakhir");
      expect(ringkas?.sisaHari).toBe(10);
      expect(ringkas?.perpanjangan).toEqual({ boleh: false, alasan: "sedang-diperiksa" });
    });

    it("dua pengajuan bersamaan hanya membuat satu pembayaran", async () => {
      await buatAnggota("kembar", { berlaku: tambahHari(HARI_INI, 3) });
      const hasil = await Promise.allSettled([1, 2, 3].map((i) => ajukanPerpanjangan(db, { anggotaId: id.kembar!, buktiPath: `bukti/k${i}.pdf`, sekarang: SEKARANG })));
      expect(hasil.filter((h) => h.status === "fulfilled")).toHaveLength(1);
      const baris = await db.select({ id: pembayaran.id }).from(pembayaran).where(and(eq(pembayaran.anggotaId, id.kembar!), eq(pembayaran.jenis, "perpanjang")));
      expect(baris).toHaveLength(1);
    });

    it("admin menerima: tanggal bertambah dari tanggal berakhir lama, nomor tetap, pengingat periode baru bisa terkirim", async () => {
      const [b] = await db.select({ id: pembayaran.id }).from(pembayaran).where(and(eq(pembayaran.anggotaId, id.perpanjang!), eq(pembayaran.status, "menunggu")));
      const lama = tambahHari(HARI_INI, 10);
      const [sebelum] = await db.select({ nomor: anggota.nomorAnggota }).from(anggota).where(eq(anggota.id, id.perpanjang!));
      const h = await terimaPembayaran(db, { pembayaranId: b!.id, adminId: admin, sekarang: SEKARANG });
      expect(h.berlakuSampaiLama).toBe(lama);
      // 12 bulan dari tanggal berakhir lama (tes lain di DB yang sama bisa sementara mengubah lama berlaku ke 6).
      expect([hitungPerpanjangan(lama, SEKARANG, 12), hitungPerpanjangan(lama, SEKARANG, 6)]).toContain(h.berlakuSampaiBaru);
      const [sesudah] = await db.select({ nomor: anggota.nomorAnggota, berlaku: anggota.berlakuSampai }).from(anggota).where(eq(anggota.id, id.perpanjang!));
      expect(sesudah).toEqual({ nomor: sebelum!.nomor, berlaku: h.berlakuSampaiBaru });
      expect((await ringkasanAkun(db, id.perpanjang!, SEKARANG))?.status).toBe("aktif");

      // Pengingat periode lama sudah tercatat; periode baru (berlaku_sampai berbeda) mendapat pengingatnya sendiri.
      await db.insert(pengingatTerkirim).values({ anggotaId: id.perpanjang!, jenis: "h-7", berlakuSampai: lama });
      const nanti = new Date(`${tambahHari(h.berlakuSampaiBaru, -3)}T03:00:00Z`);
      const p = pengirim();
      await jalankanPengingat(db, { sekarang: nanti, kirim: p.kirim });
      expect(p.terkirim.filter((t) => t.ke === email("perpanjang")).map((t) => t.jenis)).toEqual(["h-7"]);
    });

    it("riwayat webinar hanya milik sendiri (anggota_id atau email sama), kegiatan yang sudah dimulai saja", async () => {
      const buat = async (slug: string, mulai: Date) =>
        (
          await db
            .insert(kegiatan)
            .values({ slug, judul: `${JUDUL} ${slug}`, jenis: "webinar", mulai, status: "terbit", sertifikatAktif: true })
            .$returningId()
        )[0]!.id;
      const lalu = await buat("uji-anggota-lalu", new Date("2098-05-01T03:00:00Z"));
      const nanti = await buat("uji-anggota-nanti", new Date("2098-07-01T03:00:00Z"));
      await db.insert(pendaftarKegiatan).values([
        { kegiatanId: lalu, nama: "A", email: email("perpanjang"), hadir: true }, // dikenali dari email
        { kegiatanId: lalu, nama: "B", email: email("lain"), anggotaId: id.lain!, hadir: true },
        { kegiatanId: nanti, nama: "A", email: email("perpanjang"), anggotaId: id.perpanjang! },
      ]);
      const r = await riwayatWebinar(db, { anggotaId: id.perpanjang!, email: email("perpanjang") }, SEKARANG);
      expect(r.map((w) => [w.judul, w.hadir, w.kodeSertifikat])).toEqual([[`${JUDUL} uji-anggota-lalu`, true, null]]);
      expect(await ringkasanAkun(db, id.calon!, SEKARANG)).toBeNull();
    });
  });
});

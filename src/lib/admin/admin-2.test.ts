// Tes MySQL halaman admin bagian 2 (DATABASE_URL_TEST, database *_test): slug unik konten, hapus kegiatan,
// berita (ringkasan, penulis, jadwal), publikasi (DOI), pengguna (undang, diri sendiri, superadmin terakhir, sesi
// dicabut saat nonaktif). Tanpa DATABASE_URL_TEST dilewati.
import { and, eq, inArray, like, or } from "drizzle-orm";
import { migrate } from "drizzle-orm/mysql2/migrator";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { buatDb, type Db } from "@/db";
import { berita, kegiatan, logAudit, pendaftarKegiatan, penggunaAdmin, publikasi, resetSandi, sesi } from "@/db/schema";
import { GagalKeputusan } from "./keputusan";
import { hapusKegiatan, simpanBerita, simpanKegiatan, simpanPublikasi, waktuTerbitBerita } from "./konten";
import { skemaBerita, skemaKegiatan, skemaPublikasi } from "./konten-aturan";
import { EmailPenggunaDipakai, kirimUlangUndangan, ubahPengguna, undangPengguna } from "./pengguna";
import { PESAN_DIRI_SENDIRI, PESAN_SUPERADMIN_TERAKHIR } from "./pengguna-aturan";

const urlTes = process.env.DATABASE_URL_TEST;
const POLA_EMAIL = "uji-admin2-%@contoh.test";
const JUDUL = "Uji Admin2";
const TANPA_BERKAS = { baru: null, hapus: false };

describe.skipIf(!urlTes)("admin bagian 2 di MySQL (DATABASE_URL_TEST)", () => {
  let db: Db;
  let tutup: () => Promise<void>;
  let sa1: number;
  let sa2: number;
  let pengurus: number;

  const idUji = async () =>
    (await db.select({ id: penggunaAdmin.id }).from(penggunaAdmin).where(like(penggunaAdmin.email, POLA_EMAIL))).map((x) => x.id);

  async function bersihkan() {
    const ids = await idUji();
    if (ids.length) {
      await db.delete(logAudit).where(inArray(logAudit.pelakuId, ids));
      await db.delete(sesi).where(and(eq(sesi.jenis, "admin"), inArray(sesi.subjekId, ids)));
    }
    await db.delete(kegiatan).where(like(kegiatan.judul, `${JUDUL}%`));
    await db.delete(berita).where(like(berita.judul, `${JUDUL}%`));
    await db.delete(publikasi).where(like(publikasi.judul, `${JUDUL}%`));
    await db.delete(penggunaAdmin).where(like(penggunaAdmin.email, POLA_EMAIL));
  }

  async function buatAdmin(nama: string, peran: "superadmin" | "admin") {
    const [r] = await db
      .insert(penggunaAdmin)
      .values({ email: `uji-admin2-${nama}@contoh.test`, hashSandi: "-", nama: `Uji ${nama}`, peran, terakhirMasuk: new Date() })
      .$returningId();
    return r!.id;
  }

  const dataKegiatan = (judul: string, status: "draf" | "terbit" = "draf") =>
    skemaKegiatan.parse({
      judul,
      jenis: "webinar",
      tanggal: "2099-05-01",
      jam: "10:00",
      lokasiAtauTautan: "Daring",
      kuota: "",
      deskripsi: "",
      tampilDiBeranda: false,
      sertifikatAktif: true,
      status,
    });

  beforeAll(async () => {
    const namaDb = new URL(urlTes!).pathname.slice(1);
    if (!namaDb.endsWith("_test")) throw new Error(`DATABASE_URL_TEST harus menunjuk database *_test, bukan "${namaDb}"`);
    const koneksi = buatDb(urlTes!, 10);
    db = koneksi.db;
    tutup = () => koneksi.pool.promise().end();
    await migrate(db, { migrationsFolder: "drizzle" });
    await bersihkan();
    sa1 = await buatAdmin("sa1", "superadmin");
    sa2 = await buatAdmin("sa2", "superadmin");
    pengurus = await buatAdmin("pengurus", "admin");
  }, 60_000);

  afterAll(async () => {
    if (!db) return;
    await bersihkan();
    await tutup();
  });

  it("kegiatan: slug otomatis unik, ikut judul selama draf, tetap setelah terbit; audit buat/terbit/ubah", async () => {
    const a = await simpanKegiatan(db, { id: null, adminId: pengurus, data: dataKegiatan(`${JUDUL} Webinar`), gambar: TANPA_BERKAS });
    const b = await simpanKegiatan(db, { id: null, adminId: pengurus, data: dataKegiatan(`${JUDUL} Webinar`), gambar: TANPA_BERKAS });
    expect(a.slug).toBe("uji-admin2-webinar");
    expect(b.slug).toBe("uji-admin2-webinar-2");

    const c = await simpanKegiatan(db, { id: b.id, adminId: pengurus, data: dataKegiatan(`${JUDUL} Seminar Baru`), gambar: TANPA_BERKAS });
    expect(c.slug).toBe("uji-admin2-seminar-baru");
    const d = await simpanKegiatan(db, { id: b.id, adminId: pengurus, data: dataKegiatan(`${JUDUL} Seminar Baru`, "terbit"), gambar: TANPA_BERKAS });
    expect(d.slug).toBe("uji-admin2-seminar-baru");
    const e = await simpanKegiatan(db, { id: b.id, adminId: pengurus, data: dataKegiatan(`${JUDUL} Judul Lain`, "terbit"), gambar: TANPA_BERKAS });
    expect(e.slug).toBe("uji-admin2-seminar-baru");

    const [k] = await db.select().from(kegiatan).where(eq(kegiatan.id, b.id));
    expect(k).toMatchObject({ judul: `${JUDUL} Judul Lain`, status: "terbit", mulai: new Date("2099-05-01T03:00:00Z") });
    const audit = await db.select({ aksi: logAudit.aksi }).from(logAudit).where(eq(logAudit.objek, `kegiatan:${b.id}`)).orderBy(logAudit.id);
    expect(audit.map((x) => x.aksi)).toEqual(["kegiatan.buat", "kegiatan.ubah", "kegiatan.terbit", "kegiatan.ubah"]);
  });

  it("kegiatan: tidak bisa dihapus bila sudah ada pendaftar; tanpa pendaftar terhapus dan diaudit", async () => {
    const k = await simpanKegiatan(db, { id: null, adminId: pengurus, data: dataKegiatan(`${JUDUL} Hapus`), gambar: TANPA_BERKAS });
    await db.insert(pendaftarKegiatan).values({ kegiatanId: k.id, nama: "Peserta", email: "peserta@contoh.test" });
    await expect(hapusKegiatan(db, { id: k.id, adminId: pengurus })).rejects.toBeInstanceOf(GagalKeputusan);
    await db.delete(pendaftarKegiatan).where(eq(pendaftarKegiatan.kegiatanId, k.id));
    await hapusKegiatan(db, { id: k.id, adminId: pengurus });
    expect(await db.select().from(kegiatan).where(eq(kegiatan.id, k.id))).toEqual([]);
    const [audit] = await db.select().from(logAudit).where(and(eq(logAudit.objek, `kegiatan:${k.id}`), eq(logAudit.aksi, "kegiatan.hapus")));
    expect(audit?.detail).toMatchObject({ judul: `${JUDUL} Hapus` });
  });

  it("berita: ringkasan dari isi, penulis = admin, jadwal terbit, slug unik", async () => {
    const sekarang = new Date("2099-01-01T00:00:00Z");
    const data = skemaBerita.parse({
      judul: `${JUDUL} Berita`,
      kategori: "pengumuman",
      isi: "**Pembuka** berita uji.\n\nParagraf kedua.",
      waktuTerbit: "jadwal",
      tanggalTerbit: "2099-01-05",
      jamTerbit: "08:00",
      status: "terbit",
    });
    const r = await simpanBerita(db, { id: null, admin: { id: pengurus, nama: "Uji pengurus" }, data, sampul: TANPA_BERKAS, sekarang });
    const [b] = await db.select().from(berita).where(eq(berita.id, r.id));
    expect(b).toMatchObject({ slug: "uji-admin2-berita", ringkasan: "Pembuka berita uji.", penulis: "Uji pengurus", status: "terbit" });
    expect(b?.terbitPada?.toISOString()).toBe("2099-01-05T01:00:00.000Z");

    // Terbit tanpa jadwal: waktu terbit lama dipertahankan bila sudah tayang.
    const tayang = new Date("2098-12-01T00:00:00Z");
    expect(waktuTerbitBerita({ status: "terbit", jadwal: null }, { status: "terbit", terbitPada: tayang }, sekarang)).toBe(tayang);
    expect(waktuTerbitBerita({ status: "terbit", jadwal: null }, { status: "draf", terbitPada: null }, sekarang)).toBe(sekarang);
  });

  it("publikasi: DOI disimpan sebagai tautan doi.org dan audit terbit", async () => {
    const data = skemaPublikasi(2099).parse({ jenis: "jurnal", judul: `${JUDUL} Jurnal`, penulis: "A, B", tahun: "2099", doi: "10.1234/uji.1", status: "terbit" });
    const r = await simpanPublikasi(db, { id: null, adminId: pengurus, data, pdf: TANPA_BERKAS });
    const [p] = await db.select().from(publikasi).where(eq(publikasi.id, r.id));
    expect(p).toMatchObject({ tautan: "https://doi.org/10.1234/uji.1", tahun: 2099, status: "terbit" });
  });

  it("pengguna: undang membuat akun + tautan 72 jam; email ganda ditolak; kirim ulang membatalkan tautan lama", async () => {
    const sekarang = new Date("2099-01-01T00:00:00Z");
    const u = await undangPengguna(db, { adminId: sa1, nama: "Uji Undangan", email: "uji-admin2-undangan@contoh.test", peran: "admin", sekarang });
    expect(u.token).toMatch(/^[A-Za-z0-9_-]{40,}$/);
    const [token] = await db.select().from(resetSandi).where(eq(resetSandi.penggunaAdminId, u.id));
    expect(token?.kedaluwarsa.toISOString()).toBe("2099-01-04T00:00:00.000Z");
    const [akun] = await db.select().from(penggunaAdmin).where(eq(penggunaAdmin.id, u.id));
    expect(akun).toMatchObject({ aktif: true, peran: "admin", terakhirMasuk: null });

    await expect(undangPengguna(db, { adminId: sa1, nama: "Ganda", email: "uji-admin2-undangan@contoh.test", peran: "admin" })).rejects.toBeInstanceOf(EmailPenggunaDipakai);

    await kirimUlangUndangan(db, { adminId: sa1, id: u.id, sekarang });
    const semua = await db.select({ dipakai: resetSandi.dipakai }).from(resetSandi).where(eq(resetSandi.penggunaAdminId, u.id)).orderBy(resetSandi.id);
    expect(semua.map((x) => x.dipakai)).toEqual([true, false]);
    // Pengurus yang sudah pernah masuk tidak perlu undangan.
    await expect(kirimUlangUndangan(db, { adminId: sa1, id: pengurus })).rejects.toBeInstanceOf(GagalKeputusan);
  });

  it("pengguna: tidak boleh menurunkan/menonaktifkan diri sendiri; selalu ada satu superadmin aktif", async (ctx) => {
    const lain = await db
      .select({ id: penggunaAdmin.id })
      .from(penggunaAdmin)
      .where(and(eq(penggunaAdmin.peran, "superadmin"), eq(penggunaAdmin.aktif, true)));
    // Uji "superadmin terakhir" hanya bermakna bila DB uji tidak punya superadmin aktif lain.
    if (lain.some((x) => x.id !== sa1 && x.id !== sa2)) ctx.skip();

    await expect(ubahPengguna(db, { adminId: sa1, id: sa1, peran: "admin", aktif: true })).rejects.toThrow(PESAN_DIRI_SENDIRI);
    await expect(ubahPengguna(db, { adminId: sa1, id: sa1, peran: "superadmin", aktif: false })).rejects.toThrow(PESAN_DIRI_SENDIRI);

    expect(await ubahPengguna(db, { adminId: sa1, id: sa2, peran: "admin", aktif: true })).toEqual({ berubah: true });
    // sa1 kini satu-satunya superadmin aktif: tidak bisa diturunkan atau dinonaktifkan orang lain.
    await expect(ubahPengguna(db, { adminId: sa2, id: sa1, peran: "admin", aktif: true })).rejects.toThrow(PESAN_SUPERADMIN_TERAKHIR);
    await expect(ubahPengguna(db, { adminId: sa2, id: sa1, peran: "superadmin", aktif: false })).rejects.toThrow(PESAN_SUPERADMIN_TERAKHIR);

    // Dua superadmin saling menurunkan bersamaan: tepat satu yang berhasil.
    await ubahPengguna(db, { adminId: sa1, id: sa2, peran: "superadmin", aktif: true });
    const hasil = await Promise.allSettled([
      ubahPengguna(db, { adminId: sa1, id: sa2, peran: "admin", aktif: true }),
      ubahPengguna(db, { adminId: sa2, id: sa1, peran: "admin", aktif: true }),
    ]);
    expect(hasil.filter((h) => h.status === "fulfilled")).toHaveLength(1);
    const sisa = await db
      .select({ id: penggunaAdmin.id })
      .from(penggunaAdmin)
      .where(and(inArray(penggunaAdmin.id, [sa1, sa2]), eq(penggunaAdmin.peran, "superadmin"), eq(penggunaAdmin.aktif, true)));
    expect(sisa).toHaveLength(1);

    const audit = await db.select({ aksi: logAudit.aksi, detail: logAudit.detail }).from(logAudit).where(eq(logAudit.objek, `pengguna_admin:${sa2}`)).orderBy(logAudit.id);
    expect(audit[0]).toMatchObject({ aksi: "pengguna.ubah", detail: { peranDari: "superadmin", peranKe: "admin" } });
  });

  it("pengguna: nonaktif mencabut semua sesinya dan diaudit; bisa diaktifkan lagi", async () => {
    const pelaku = (await db.select({ id: penggunaAdmin.id }).from(penggunaAdmin).where(and(or(eq(penggunaAdmin.id, sa1), eq(penggunaAdmin.id, sa2)), eq(penggunaAdmin.peran, "superadmin"))))[0]!.id;
    await db.insert(sesi).values({ id: "a".repeat(64), jenis: "admin", subjekId: pengurus, kedaluwarsa: new Date("2100-01-01T00:00:00Z") });
    await ubahPengguna(db, { adminId: pelaku, id: pengurus, peran: "admin", aktif: false });
    expect(await db.select().from(sesi).where(and(eq(sesi.jenis, "admin"), eq(sesi.subjekId, pengurus)))).toEqual([]);
    await ubahPengguna(db, { adminId: pelaku, id: pengurus, peran: "admin", aktif: true });
    const audit = await db.select({ aksi: logAudit.aksi }).from(logAudit).where(eq(logAudit.objek, `pengguna_admin:${pengurus}`)).orderBy(logAudit.id);
    expect(audit.map((x) => x.aksi)).toEqual(["pengguna.nonaktif", "pengguna.aktifkan"]);
  });
});

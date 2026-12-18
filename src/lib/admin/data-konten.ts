// Kueri baca halaman konten admin (B6, B7, B8): daftar berfilter dengan pagination server dan data formulir ubah.
// Dibaca saat permintaan (connection()); akses dicek pemanggil (PanelAdmin / wajibAdmin).
import "server-only";
import { and, asc, count, desc, eq, gt, isNull, lte, or, sql, type SQL } from "drizzle-orm";
import { connection } from "next/server";
import { getDb } from "@/db";
import { berita, kegiatan, publikasi, type JENIS_PUBLIKASI } from "@/db/schema";
import { ukuranBerkasPublik } from "@/lib/berkas-publik";
import type { FilterBerita, FilterKegiatan, FilterPublikasi } from "./konten-aturan";

type Halaman = { halaman: number; ukuran: number };
type HasilDaftar<T> = { baris: T[]; total: number };

const akhirKegiatan = sql`coalesce(${kegiatan.selesai}, ${kegiatan.mulai})`;
// Kolom luar ditulis lengkap: di daftar select, Drizzle merender `${kegiatan.id}` tanpa nama tabel sehingga `id` akan
// terikat ke `p.id` di dalam subkueri.
const jumlahPendaftar = sql<number>`(select count(*) from pendaftar_kegiatan p where p.kegiatan_id = \`kegiatan\`.\`id\`)`.mapWith(Number);

// ---------------------------------------------------------------------------------------------------------------
// Kegiatan
// ---------------------------------------------------------------------------------------------------------------

export type BarisKegiatanAdmin = {
  id: number;
  judul: string;
  jenis: (typeof kegiatan.$inferSelect)["jenis"];
  status: (typeof kegiatan.$inferSelect)["status"];
  mulai: Date;
  selesai: Date | null;
  pendaftaranDitutup: Date | null;
  kuota: number | null;
  pendaftar: number;
};

function syaratKegiatan(filter: FilterKegiatan, sekarang: Date): SQL | undefined {
  switch (filter) {
    case "dibuka":
      return and(eq(kegiatan.status, "terbit"), sql`${akhirKegiatan} >= ${sekarang}`);
    case "selesai":
      return and(eq(kegiatan.status, "terbit"), sql`${akhirKegiatan} < ${sekarang}`);
    case "draf":
      return eq(kegiatan.status, "draf");
    default:
      return undefined;
  }
}

/** B6: yang akan datang dulu (terdekat di atas), lalu draf, lalu yang sudah lewat (terbaru di atas). */
export async function daftarKegiatanAdmin(o: Halaman & { filter: FilterKegiatan; sekarang?: Date }): Promise<HasilDaftar<BarisKegiatanAdmin>> {
  await connection();
  const sekarang = o.sekarang ?? new Date();
  const db = getDb();
  const syarat = syaratKegiatan(o.filter, sekarang);
  const grup = sql`case when ${kegiatan.status} = 'terbit' and ${akhirKegiatan} >= ${sekarang} then 0 when ${kegiatan.status} = 'draf' then 1 else 2 end`;
  const [baris, [{ total } = { total: 0 }]] = await Promise.all([
    db
      .select({
        id: kegiatan.id,
        judul: kegiatan.judul,
        jenis: kegiatan.jenis,
        status: kegiatan.status,
        mulai: kegiatan.mulai,
        selesai: kegiatan.selesai,
        pendaftaranDitutup: kegiatan.pendaftaranDitutup,
        kuota: kegiatan.kuota,
        pendaftar: jumlahPendaftar,
      })
      .from(kegiatan)
      .where(syarat)
      .orderBy(asc(grup), sql`case when ${grup} = 0 then ${kegiatan.mulai} end asc`, desc(kegiatan.mulai), desc(kegiatan.id))
      .limit(o.ukuran)
      .offset((o.halaman - 1) * o.ukuran),
    db.select({ total: count() }).from(kegiatan).where(syarat),
  ]);
  return { baris, total };
}

export type KegiatanUbah = {
  id: number;
  slug: string;
  judul: string;
  jenis: BarisKegiatanAdmin["jenis"];
  status: BarisKegiatanAdmin["status"];
  mulai: Date;
  lokasiAtauTautan: string | null;
  kuota: number | null;
  deskripsi: string | null;
  tampilDiBeranda: boolean;
  sertifikatAktif: boolean;
  gambarPath: string | null;
  pendaftar: number;
};

export async function kegiatanUntukDiubah(id: number): Promise<KegiatanUbah | null> {
  await connection();
  const [k] = await getDb()
    .select({
      id: kegiatan.id,
      slug: kegiatan.slug,
      judul: kegiatan.judul,
      jenis: kegiatan.jenis,
      status: kegiatan.status,
      mulai: kegiatan.mulai,
      lokasiAtauTautan: kegiatan.lokasiAtauTautan,
      kuota: kegiatan.kuota,
      deskripsi: kegiatan.deskripsi,
      tampilDiBeranda: kegiatan.tampilDiBeranda,
      sertifikatAktif: kegiatan.sertifikatAktif,
      gambarPath: kegiatan.gambarPath,
      pendaftar: jumlahPendaftar,
    })
    .from(kegiatan)
    .where(eq(kegiatan.id, id))
    .limit(1);
  return k ?? null;
}

// ---------------------------------------------------------------------------------------------------------------
// Berita
// ---------------------------------------------------------------------------------------------------------------

export type BarisBeritaAdmin = {
  id: number;
  judul: string;
  kategori: (typeof berita.$inferSelect)["kategori"];
  status: (typeof berita.$inferSelect)["status"];
  terbitPada: Date | null;
  diperbaruiPada: Date;
};

function syaratBerita(filter: FilterBerita, sekarang: Date): SQL | undefined {
  switch (filter) {
    case "terbit":
      return and(eq(berita.status, "terbit"), or(isNull(berita.terbitPada), lte(berita.terbitPada, sekarang)));
    case "terjadwal":
      return and(eq(berita.status, "terbit"), gt(berita.terbitPada, sekarang));
    case "draf":
      return eq(berita.status, "draf");
    default:
      return undefined;
  }
}

/** B7: terbaru di atas (waktu terbit, atau waktu diubah untuk draf). */
export async function daftarBeritaAdmin(o: Halaman & { filter: FilterBerita; sekarang?: Date }): Promise<HasilDaftar<BarisBeritaAdmin>> {
  await connection();
  const sekarang = o.sekarang ?? new Date();
  const db = getDb();
  const syarat = syaratBerita(o.filter, sekarang);
  const [baris, [{ total } = { total: 0 }]] = await Promise.all([
    db
      .select({
        id: berita.id,
        judul: berita.judul,
        kategori: berita.kategori,
        status: berita.status,
        terbitPada: berita.terbitPada,
        diperbaruiPada: berita.diperbaruiPada,
      })
      .from(berita)
      .where(syarat)
      .orderBy(
        desc(sql`case when ${berita.status} = 'draf' then ${berita.diperbaruiPada} else coalesce(${berita.terbitPada}, ${berita.diperbaruiPada}) end`),
        desc(berita.id),
      )
      .limit(o.ukuran)
      .offset((o.halaman - 1) * o.ukuran),
    db.select({ total: count() }).from(berita).where(syarat),
  ]);
  return { baris, total };
}

export type BeritaUbah = BarisBeritaAdmin & { slug: string; isi: string; gambarPath: string | null };

export async function beritaUntukDiubah(id: number): Promise<BeritaUbah | null> {
  await connection();
  const [b] = await getDb()
    .select({
      id: berita.id,
      slug: berita.slug,
      judul: berita.judul,
      kategori: berita.kategori,
      status: berita.status,
      terbitPada: berita.terbitPada,
      diperbaruiPada: berita.diperbaruiPada,
      isi: berita.isi,
      gambarPath: berita.gambarPath,
    })
    .from(berita)
    .where(eq(berita.id, id))
    .limit(1);
  return b ?? null;
}

// ---------------------------------------------------------------------------------------------------------------
// Publikasi
// ---------------------------------------------------------------------------------------------------------------

export type BarisPublikasiAdmin = {
  id: number;
  judul: string;
  jenis: (typeof JENIS_PUBLIKASI)[number];
  tahun: number;
  penulis: string;
  tautan: string | null;
  berkasPath: string | null;
  status: (typeof publikasi.$inferSelect)["status"];
  /** Ukuran PDF unggahan (byte), null bila tidak ada berkas. */
  ukuranPdf: number | null;
};

/** B8: tahun terbaru dulu. */
export async function daftarPublikasiAdmin(o: Halaman & { filter: FilterPublikasi }): Promise<HasilDaftar<BarisPublikasiAdmin>> {
  await connection();
  const db = getDb();
  const syarat = o.filter === "semua" ? undefined : eq(publikasi.jenis, o.filter);
  const [mentah, [{ total } = { total: 0 }]] = await Promise.all([
    db
      .select({
        id: publikasi.id,
        judul: publikasi.judul,
        jenis: publikasi.jenis,
        tahun: publikasi.tahun,
        penulis: publikasi.penulis,
        tautan: publikasi.tautan,
        berkasPath: publikasi.berkasPath,
        status: publikasi.status,
      })
      .from(publikasi)
      .where(syarat)
      .orderBy(desc(publikasi.tahun), desc(publikasi.id))
      .limit(o.ukuran)
      .offset((o.halaman - 1) * o.ukuran),
    db.select({ total: count() }).from(publikasi).where(syarat),
  ]);
  const baris = await Promise.all(mentah.map(async (p) => ({ ...p, ukuranPdf: await ukuranBerkasPublik(p.berkasPath) })));
  return { baris, total };
}

export async function publikasiUntukDiubah(id: number): Promise<BarisPublikasiAdmin | null> {
  await connection();
  const [p] = await getDb()
    .select({
      id: publikasi.id,
      judul: publikasi.judul,
      jenis: publikasi.jenis,
      tahun: publikasi.tahun,
      penulis: publikasi.penulis,
      tautan: publikasi.tautan,
      berkasPath: publikasi.berkasPath,
      status: publikasi.status,
    })
    .from(publikasi)
    .where(eq(publikasi.id, id))
    .limit(1);
  return p ? { ...p, ukuranPdf: await ukuranBerkasPublik(p.berkasPath) } : null;
}

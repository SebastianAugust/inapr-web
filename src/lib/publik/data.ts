// Bacaan database untuk halaman publik. Setiap fungsi memanggil `connection()` lebih dulu: data dibaca saat
// permintaan (bukan saat build), jadi build tidak butuh database dan isi selalu segar. Komponen pemanggilnya
// harus berada di dalam <Suspense> (aturan cacheComponents Next 16).
//
// KEAMANAN: kueri anggota hanya memilih kolom yang aman dipublikasikan (nama, institusi, area riset).
// Jangan menambah email, telepon, nomor anggota, id, foto, atau kolom lain ke hasil fungsi direktori.
import "server-only";
import { and, asc, count, desc, eq, gte, isNotNull, like, lte, or, sql, type SQL } from "drizzle-orm";
import { connection } from "next/server";
import { cache } from "react";
import { getDb } from "@/db";
import { anggota, berita, kegiatan, KATEGORI_BERITA, JENIS_PUBLIKASI, pendaftarKegiatan, pengaturan, publikasi } from "@/db/schema";
import { tanggalJakarta } from "@/lib/domain/tanggal";
import { PENGATURAN_AWAL } from "@/lib/pengaturan";
import { batasUnggahEfektif } from "@/lib/pendaftaran/skema";
import { batasKerasUnggah } from "@/lib/storage/batas";
import { bersihkanArea, escapeLike, urutkanArea } from "./direktori";
import type { JenisKegiatan } from "./kegiatan";

export type KategoriBerita = (typeof KATEGORI_BERITA)[number];
export type JenisPublikasi = (typeof JENIS_PUBLIKASI)[number];

// ---------------------------------------------------------------------------------------------------------------
// Pengaturan
// ---------------------------------------------------------------------------------------------------------------

export type PengaturanPublik = { biayaKeanggotaan: number; lamaBerlakuBulan: number; batasUnggahByte: number };

function angka(nilai: string | undefined, cadangan: string): number {
  const n = Number(nilai ?? cadangan);
  return Number.isFinite(n) && n >= 0 ? n : Number(cadangan);
}

export const ambilPengaturanPublik = cache(async (): Promise<PengaturanPublik> => {
  await connection();
  const baris = await getDb()
    .select({ kunci: pengaturan.kunci, nilai: pengaturan.nilai })
    .from(pengaturan)
    .where(or(eq(pengaturan.kunci, "biaya_keanggotaan"), eq(pengaturan.kunci, "lama_berlaku_bulan"), eq(pengaturan.kunci, "batas_upload_mb")));
  const peta = new Map(baris.map((b) => [b.kunci, b.nilai]));
  return {
    biayaKeanggotaan: angka(peta.get("biaya_keanggotaan"), PENGATURAN_AWAL.biaya_keanggotaan),
    lamaBerlakuBulan: angka(peta.get("lama_berlaku_bulan"), PENGATURAN_AWAL.lama_berlaku_bulan),
    batasUnggahByte: batasUnggahEfektif(angka(peta.get("batas_upload_mb"), PENGATURAN_AWAL.batas_upload_mb), batasKerasUnggah()),
  };
});

// ---------------------------------------------------------------------------------------------------------------
// Kegiatan
// ---------------------------------------------------------------------------------------------------------------

const kolomKegiatanRingkas = {
  slug: kegiatan.slug,
  judul: kegiatan.judul,
  jenis: kegiatan.jenis,
  mulai: kegiatan.mulai,
  selesai: kegiatan.selesai,
  lokasiAtauTautan: kegiatan.lokasiAtauTautan,
  pendaftaranDitutup: kegiatan.pendaftaranDitutup,
  kuota: kegiatan.kuota,
  tampilDiBeranda: kegiatan.tampilDiBeranda,
  tautanMateri: kegiatan.tautanMateri,
  pembicara: kegiatan.pembicara,
};

export type KegiatanRingkas = {
  slug: string;
  judul: string;
  jenis: JenisKegiatan;
  mulai: Date;
  selesai: Date | null;
  lokasiAtauTautan: string | null;
  pendaftaranDitutup: Date | null;
  kuota: number | null;
  tampilDiBeranda: boolean;
  tautanMateri: string | null;
  pembicara: Array<{ nama: string; jabatan?: string }> | null;
  jumlahPendaftar: number;
};

// Kolom luar ditulis lengkap: pada select satu tabel, Drizzle merender `${kegiatan.id}` tanpa nama tabel sehingga
// `id` terikat ke `pendaftar_kegiatan.id` di dalam subkueri dan hitungannya salah.
const jumlahPendaftar = sql<number>`(select count(*) from ${pendaftarKegiatan} p where p.kegiatan_id = \`kegiatan\`.\`id\`)`.mapWith(Number);

/** Batas "lewat": selesai (atau mulai bila selesai kosong) sebelum sekarang. */
const akhirKegiatan = sql`coalesce(${kegiatan.selesai}, ${kegiatan.mulai})`;

function filterJenis(jenis?: JenisKegiatan): SQL | undefined {
  return jenis ? eq(kegiatan.jenis, jenis) : undefined;
}

/** Kegiatan terbit yang belum selesai, paling dekat dulu. */
export async function kegiatanMendatang(opsi: { batas: number; jenis?: JenisKegiatan }): Promise<KegiatanRingkas[]> {
  await connection();
  const sekarang = new Date();
  return getDb()
    .select({ ...kolomKegiatanRingkas, jumlahPendaftar })
    .from(kegiatan)
    .where(and(eq(kegiatan.status, "terbit"), gte(akhirKegiatan, sekarang), filterJenis(opsi.jenis)))
    .orderBy(asc(kegiatan.mulai))
    .limit(opsi.batas);
}

/** Kegiatan terbit yang sudah selesai, paling baru dulu. */
export async function kegiatanLalu(opsi: { batas: number; jenis?: JenisKegiatan }): Promise<{ baris: KegiatanRingkas[]; total: number }> {
  await connection();
  const sekarang = new Date();
  const syarat = and(eq(kegiatan.status, "terbit"), sql`${akhirKegiatan} < ${sekarang}`, filterJenis(opsi.jenis));
  const db = getDb();
  const [baris, [jumlah]] = await Promise.all([
    db
      .select({ ...kolomKegiatanRingkas, jumlahPendaftar })
      .from(kegiatan)
      .where(syarat)
      .orderBy(desc(kegiatan.mulai))
      .limit(opsi.batas),
    db.select({ n: count() }).from(kegiatan).where(syarat),
  ]);
  return { baris, total: jumlah?.n ?? 0 };
}

export type KegiatanDetail = KegiatanRingkas & {
  deskripsi: string | null;
  gambarPath: string | null;
  biaya: string | null;
  sertifikatAktif: boolean;
};

export const kegiatanDenganSlug = cache(async (slug: string): Promise<KegiatanDetail | null> => {
  await connection();
  const [baris] = await getDb()
    .select({
      ...kolomKegiatanRingkas,
      jumlahPendaftar,
      deskripsi: kegiatan.deskripsi,
      gambarPath: kegiatan.gambarPath,
      biaya: kegiatan.biaya,
      sertifikatAktif: kegiatan.sertifikatAktif,
    })
    .from(kegiatan)
    .where(and(eq(kegiatan.slug, slug), eq(kegiatan.status, "terbit")))
    .limit(1);
  return baris ?? null;
});

// ---------------------------------------------------------------------------------------------------------------
// Direktori anggota
// ---------------------------------------------------------------------------------------------------------------

/** Satu-satunya bentuk data anggota yang boleh keluar ke halaman publik. */
export type AnggotaPublik = { nama: string; institusi: string; areaRiset: string[] };

const kolomAnggotaPublik = { nama: anggota.nama, institusi: anggota.institusi, areaRiset: anggota.areaRiset };

/** Anggota aktif yang setuju tampil: disetujui, masa berlaku belum lewat (kalender WIB), tampil_di_direktori. */
function syaratDirektori(): SQL {
  const hariIni = tanggalJakarta(new Date());
  return and(
    eq(anggota.statusPendaftaran, "disetujui"),
    eq(anggota.tampilDiDirektori, true),
    isNotNull(anggota.berlakuSampai),
    gte(anggota.berlakuSampai, hariIni),
  ) as SQL;
}


export async function anggotaTerbaru(batas: number): Promise<AnggotaPublik[]> {
  await connection();
  const baris = await getDb()
    .select(kolomAnggotaPublik)
    .from(anggota)
    .where(syaratDirektori())
    .orderBy(desc(anggota.disetujuiPada), desc(anggota.id))
    .limit(batas);
  return baris.map((b) => ({ ...b, areaRiset: bersihkanArea(b.areaRiset) }));
}

export async function cariDirektori(opsi: {
  q?: string;
  area?: string;
  halaman: number;
  ukuran: number;
}): Promise<{ baris: AnggotaPublik[]; total: number }> {
  await connection();
  const syarat: Array<SQL | undefined> = [syaratDirektori()];
  const q = opsi.q?.trim();
  if (q) {
    const pola = `%${escapeLike(q)}%`;
    syarat.push(or(like(anggota.nama, pola), like(anggota.institusi, pola)));
  }
  if (opsi.area) syarat.push(sql`json_contains(${anggota.areaRiset}, json_quote(${opsi.area}))`);
  const where = and(...syarat);
  const db = getDb();
  const [baris, [jumlah]] = await Promise.all([
    db
      .select(kolomAnggotaPublik)
      .from(anggota)
      .where(where)
      .orderBy(desc(anggota.disetujuiPada), desc(anggota.id))
      .limit(opsi.ukuran)
      .offset((opsi.halaman - 1) * opsi.ukuran),
    db.select({ n: count() }).from(anggota).where(where),
  ]);
  return { baris: baris.map((b) => ({ ...b, areaRiset: bersihkanArea(b.areaRiset) })), total: jumlah?.n ?? 0 };
}

/** Area riset yang dimiliki anggota direktori, urut jumlah anggota lalu urutan AREA_RISET. */
export async function areaDirektori(): Promise<string[]> {
  await connection();
  const baris = await getDb().select({ areaRiset: anggota.areaRiset }).from(anggota).where(syaratDirektori());
  const hitung = new Map<string, number>();
  for (const b of baris) for (const a of new Set(bersihkanArea(b.areaRiset))) hitung.set(a, (hitung.get(a) ?? 0) + 1);
  return urutkanArea(hitung);
}


/** Angka di G1: anggota aktif dan kegiatan yang sudah terselenggara. */
export async function statistikTentang(): Promise<{ anggotaAktif: number; kegiatanSelesai: number }> {
  await connection();
  const hariIni = tanggalJakarta(new Date());
  const sekarang = new Date();
  const db = getDb();
  const [[a], [k]] = await Promise.all([
    db
      .select({ n: count() })
      .from(anggota)
      .where(and(eq(anggota.statusPendaftaran, "disetujui"), gte(anggota.berlakuSampai, hariIni))),
    db
      .select({ n: count() })
      .from(kegiatan)
      .where(and(eq(kegiatan.status, "terbit"), sql`${akhirKegiatan} < ${sekarang}`)),
  ]);
  return { anggotaAktif: a?.n ?? 0, kegiatanSelesai: k?.n ?? 0 };
}

// ---------------------------------------------------------------------------------------------------------------
// Berita
// ---------------------------------------------------------------------------------------------------------------

export type BeritaRingkas = {
  slug: string;
  judul: string;
  kategori: KategoriBerita;
  ringkasan: string;
  gambarPath: string | null;
  terbitPada: Date | null;
};

const kolomBeritaRingkas = {
  slug: berita.slug,
  judul: berita.judul,
  kategori: berita.kategori,
  ringkasan: berita.ringkasan,
  gambarPath: berita.gambarPath,
  terbitPada: berita.terbitPada,
};

/** Berita terbit yang waktu terbitnya sudah lewat (penjadwalan ke depan tidak tampil lebih awal). */
function syaratBeritaTerbit(): SQL {
  return and(eq(berita.status, "terbit"), isNotNull(berita.terbitPada), lte(berita.terbitPada, new Date())) as SQL;
}

export async function daftarBerita(opsi: { batas: number; kategori?: KategoriBerita }): Promise<{ baris: BeritaRingkas[]; total: number }> {
  await connection();
  const syarat = and(syaratBeritaTerbit(), opsi.kategori ? eq(berita.kategori, opsi.kategori) : undefined);
  const db = getDb();
  const [baris, [jumlah]] = await Promise.all([
    db.select(kolomBeritaRingkas).from(berita).where(syarat).orderBy(desc(berita.terbitPada), desc(berita.id)).limit(opsi.batas),
    db.select({ n: count() }).from(berita).where(syarat),
  ]);
  return { baris, total: jumlah?.n ?? 0 };
}

export type BeritaDetail = BeritaRingkas & { isi: string; penulis: string | null };

export const beritaDenganSlug = cache(async (slug: string): Promise<BeritaDetail | null> => {
  await connection();
  const [baris] = await getDb()
    .select({ ...kolomBeritaRingkas, isi: berita.isi, penulis: berita.penulis })
    .from(berita)
    .where(and(eq(berita.slug, slug), syaratBeritaTerbit()))
    .limit(1);
  return baris ?? null;
});

export async function beritaLainnya(kecualiSlug: string, batas: number): Promise<BeritaRingkas[]> {
  await connection();
  return getDb()
    .select(kolomBeritaRingkas)
    .from(berita)
    .where(and(syaratBeritaTerbit(), sql`${berita.slug} <> ${kecualiSlug}`))
    .orderBy(desc(berita.terbitPada), desc(berita.id))
    .limit(batas);
}

// ---------------------------------------------------------------------------------------------------------------
// Publikasi
// ---------------------------------------------------------------------------------------------------------------

export type PublikasiRingkas = {
  judul: string;
  penulis: string;
  penerbit: string | null;
  tahun: number;
  jenis: JenisPublikasi;
  tautan: string | null;
  berkasPath: string | null;
};

const kolomPublikasi = {
  judul: publikasi.judul,
  penulis: publikasi.penulis,
  penerbit: publikasi.penerbit,
  tahun: publikasi.tahun,
  jenis: publikasi.jenis,
  tautan: publikasi.tautan,
  berkasPath: publikasi.berkasPath,
};

export async function daftarPublikasi(opsi: { jenis?: JenisPublikasi; tahun?: number; batas?: number }): Promise<PublikasiRingkas[]> {
  await connection();
  const kueri = getDb()
    .select(kolomPublikasi)
    .from(publikasi)
    .where(
      and(
        eq(publikasi.status, "terbit"),
        opsi.jenis ? eq(publikasi.jenis, opsi.jenis) : undefined,
        opsi.tahun ? eq(publikasi.tahun, opsi.tahun) : undefined,
      ),
    )
    .orderBy(desc(publikasi.tahun), desc(publikasi.id));
  return opsi.batas ? kueri.limit(opsi.batas) : kueri;
}

export async function tahunPublikasi(): Promise<number[]> {
  await connection();
  const baris = await getDb()
    .selectDistinct({ tahun: publikasi.tahun })
    .from(publikasi)
    .where(eq(publikasi.status, "terbit"))
    .orderBy(desc(publikasi.tahun));
  return baris.map((b) => b.tahun);
}

// ---------------------------------------------------------------------------------------------------------------
// Sitemap
// ---------------------------------------------------------------------------------------------------------------

export async function entriSitemap(): Promise<{
  kegiatan: Array<{ slug: string; diperbarui: Date }>;
  berita: Array<{ slug: string; diperbarui: Date }>;
}> {
  await connection();
  const db = getDb();
  const [k, b] = await Promise.all([
    db.select({ slug: kegiatan.slug, diperbarui: kegiatan.diperbaruiPada }).from(kegiatan).where(eq(kegiatan.status, "terbit")),
    db.select({ slug: berita.slug, diperbarui: berita.diperbaruiPada }).from(berita).where(syaratBeritaTerbit()),
  ]);
  return { kegiatan: k, berita: b };
}

// Bacaan database panel admin (B1, B2, B5, B9). Setiap fungsi memanggil `connection()`: data dibaca saat permintaan.
// Pemanggil WAJIB sudah lolos penjaga admin (PanelAdmin / wajibAdmin); modul ini tidak memeriksa sesi.
import "server-only";
import { and, asc, count, desc, eq, gt, gte, like, lt, lte, or, sql, sum, type SQL } from "drizzle-orm";
import { connection } from "next/server";
import { cache } from "react";
import { getDb } from "@/db";
import { anggota, kegiatan, pembayaran, pendaftarKegiatan, penggunaAdmin, sertifikat } from "@/db/schema";
import { infoBerkasPrivat } from "@/lib/berkas-privat";
import { statusAnggota, type StatusAnggota } from "@/lib/domain/keanggotaan";
import { bacaAturanKeanggotaan, type AturanKeanggotaan } from "@/lib/pengaturan-db";
import { bersihkanArea, escapeLike } from "@/lib/publik/direktori";
import {
  awalBulanJakarta,
  batasStatus,
  hariSejak,
  type Arah,
  type FilterAnggota,
  type FilterInvoice,
  type FilterPendaftaran,
  type UrutAnggota,
} from "./aturan";

/** Pengaturan keanggotaan untuk satu permintaan (dibaca sekali per render). */
export const aturanKeanggotaan = cache(async (): Promise<AturanKeanggotaan> => {
  await connection();
  return bacaAturanKeanggotaan(getDb());
});

/** Jumlah pendaftaran menunggu (lencana menu Pendaftaran). */
export const jumlahMenunggu = cache(async (): Promise<number> => {
  await connection();
  const [r] = await getDb().select({ n: count() }).from(anggota).where(eq(anggota.statusPendaftaran, "menunggu"));
  return r?.n ?? 0;
});

const disetujui = eq(anggota.statusPendaftaran, "disetujui");

/** Nilai datetime dari agregat SQL mentah (driver mengembalikan teks UTC "YYYY-MM-DD HH:MM:SS", atau Date). */
function keWaktu(v: unknown): Date | null {
  const d = v instanceof Date ? v : typeof v === "string" ? new Date(`${v.replace(" ", "T")}Z`) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
}

// ---------------------------------------------------------------------------------------------------------------
// B1 Ringkasan
// ---------------------------------------------------------------------------------------------------------------

export type BarisPendaftaran = {
  id: number;
  nama: string;
  institusi: string;
  status: "menunggu" | "disetujui" | "ditolak";
  dikirim: Date;
};

const kolomBarisPendaftaran = {
  id: anggota.id,
  nama: anggota.nama,
  institusi: anggota.institusi,
  status: anggota.statusPendaftaran,
  dikirim: anggota.dibuatPada,
};

export type Ringkasan = {
  menunggu: { jumlah: number; terlamaHari: number | null };
  anggota: { aktif: number; baruBulanIni: number; segeraBerakhir: number };
  kegiatan: { id: number; slug: string; judul: string; jenis: string; mulai: Date; pendaftar: number; pendaftarAnggota: number } | null;
  sertifikatBulanIni: number;
  perluDiperiksa: BarisPendaftaran[];
};

export async function ambilRingkasan(): Promise<Ringkasan> {
  await connection();
  const db = getDb();
  const sekarang = new Date();
  const aturan = await aturanKeanggotaan();
  const { hariIni, batasSegera } = batasStatus(sekarang, aturan.ambangSegeraBerakhirHari);
  const awalBulan = awalBulanJakarta(sekarang);

  const [[menunggu], [aktif], [baru], [segera], [berikut], [sert], perlu] = await Promise.all([
    db.select({ n: count(), terlama: sql<unknown>`min(${anggota.dibuatPada})` }).from(anggota).where(eq(anggota.statusPendaftaran, "menunggu")),
    db.select({ n: count() }).from(anggota).where(and(disetujui, gte(anggota.berlakuSampai, hariIni))),
    db.select({ n: count() }).from(anggota).where(and(disetujui, gte(anggota.disetujuiPada, awalBulan))),
    db.select({ n: count() }).from(anggota).where(and(disetujui, gte(anggota.berlakuSampai, hariIni), lte(anggota.berlakuSampai, batasSegera))),
    db
      .select({ id: kegiatan.id, slug: kegiatan.slug, judul: kegiatan.judul, jenis: kegiatan.jenis, mulai: kegiatan.mulai })
      .from(kegiatan)
      .where(and(eq(kegiatan.status, "terbit"), gte(kegiatan.mulai, sekarang)))
      .orderBy(asc(kegiatan.mulai))
      .limit(1),
    db.select({ n: count() }).from(sertifikat).where(gte(sertifikat.terbitPada, awalBulan)),
    // Menunggu lebih dulu, lalu yang terbaru (B1 "Perlu diperiksa").
    db
      .select(kolomBarisPendaftaran)
      .from(anggota)
      .orderBy(sql`${anggota.statusPendaftaran} = 'menunggu' desc`, desc(anggota.dibuatPada), desc(anggota.id))
      .limit(5),
  ]);

  let kegiatanBerikut: Ringkasan["kegiatan"] = null;
  if (berikut) {
    const [p] = await db
      .select({ n: count(), anggota: sql<number>`sum(${pendaftarKegiatan.anggotaId} is not null)` })
      .from(pendaftarKegiatan)
      .where(eq(pendaftarKegiatan.kegiatanId, berikut.id));
    kegiatanBerikut = { ...berikut, pendaftar: p?.n ?? 0, pendaftarAnggota: Number(p?.anggota ?? 0) };
  }

  const terlama = keWaktu(menunggu?.terlama);
  return {
    menunggu: { jumlah: menunggu?.n ?? 0, terlamaHari: terlama ? hariSejak(terlama, sekarang) : null },
    anggota: { aktif: aktif?.n ?? 0, baruBulanIni: baru?.n ?? 0, segeraBerakhir: segera?.n ?? 0 },
    kegiatan: kegiatanBerikut,
    sertifikatBulanIni: sert?.n ?? 0,
    perluDiperiksa: perlu,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// B2 Pendaftaran
// ---------------------------------------------------------------------------------------------------------------

export async function daftarPendaftaran(opsi: { filter: FilterPendaftaran; halaman: number; ukuran: number }) {
  await connection();
  const db = getDb();
  const where = opsi.filter === "semua" ? undefined : eq(anggota.statusPendaftaran, opsi.filter);
  // Antrean menunggu: yang paling lama menunggu di atas. Lainnya: terbaru dulu.
  const urut = opsi.filter === "menunggu" ? [asc(anggota.dibuatPada), asc(anggota.id)] : [desc(anggota.dibuatPada), desc(anggota.id)];
  const [baris, [jumlah], perStatus] = await Promise.all([
    db
      .select(kolomBarisPendaftaran)
      .from(anggota)
      .where(where)
      .orderBy(...urut)
      .limit(opsi.ukuran)
      .offset((opsi.halaman - 1) * opsi.ukuran),
    db.select({ n: count() }).from(anggota).where(where),
    db.select({ status: anggota.statusPendaftaran, n: count() }).from(anggota).groupBy(anggota.statusPendaftaran),
  ]);
  const hitung = { menunggu: 0, disetujui: 0, ditolak: 0 };
  for (const s of perStatus) hitung[s.status] = s.n;
  return { baris: baris as BarisPendaftaran[], total: jumlah?.n ?? 0, hitung };
}

export type BerkasTampil = { path: string; ukuran: number; jenis: "jpg" | "png" | "pdf" } | null;

async function berkas(path: string | null): Promise<BerkasTampil> {
  const info = await infoBerkasPrivat(path);
  return info && path ? { path, ...info } : null;
}

export async function detailPendaftaran(id: number) {
  await connection();
  const db = getDb();
  const [a] = await db
    .select({
      id: anggota.id,
      nama: anggota.nama,
      email: anggota.email,
      telepon: anggota.telepon,
      institusi: anggota.institusi,
      areaRiset: anggota.areaRiset,
      profilSingkat: anggota.profilSingkat,
      fotoPath: anggota.fotoPath,
      tampilDiDirektori: anggota.tampilDiDirektori,
      status: anggota.statusPendaftaran,
      alasanPenolakan: anggota.alasanPenolakan,
      nomorAnggota: anggota.nomorAnggota,
      berlakuSampai: anggota.berlakuSampai,
      disetujuiPada: anggota.disetujuiPada,
      disetujuiOleh: penggunaAdmin.nama,
      dikirim: anggota.dibuatPada,
    })
    .from(anggota)
    .leftJoin(penggunaAdmin, eq(penggunaAdmin.id, anggota.disetujuiOleh))
    .where(eq(anggota.id, id));
  if (!a) return null;
  // Pembayaran pendaftaran terbaru (pendaftar yang dulu ditolak bisa punya beberapa).
  const [bayar] = await db
    .select({ id: pembayaran.id, jumlah: pembayaran.jumlah, buktiPath: pembayaran.buktiPath, status: pembayaran.status, catatan: pembayaran.catatan })
    .from(pembayaran)
    .where(and(eq(pembayaran.anggotaId, id), eq(pembayaran.jenis, "daftar")))
    .orderBy(desc(pembayaran.dibuatPada), desc(pembayaran.id))
    .limit(1);
  const [foto, bukti] = await Promise.all([berkas(a.fotoPath), berkas(bayar?.buktiPath ?? null)]);
  return { ...a, areaRiset: bersihkanArea(a.areaRiset), foto, pembayaran: bayar ? { ...bayar, bukti } : null };
}

// ---------------------------------------------------------------------------------------------------------------
// B5 Anggota
// ---------------------------------------------------------------------------------------------------------------

export type BarisAnggota = {
  id: number;
  nomorAnggota: string | null;
  nama: string;
  email: string;
  institusi: string;
  telepon: string;
  areaRiset: string[];
  tampilDiDirektori: boolean;
  disetujuiPada: Date | null;
  berlakuSampai: string | null;
  status: StatusAnggota | null;
};

const KOLOM_URUT = {
  nomor: anggota.nomorAnggota,
  nama: anggota.nama,
  institusi: anggota.institusi,
  berlaku: anggota.berlakuSampai,
} as const;

function syaratAnggota(opsi: { q?: string; filter: FilterAnggota }, batas: { hariIni: string; batasSegera: string }): SQL {
  const syarat: Array<SQL | undefined> = [disetujui];
  if (opsi.filter === "kedaluwarsa") syarat.push(or(lt(anggota.berlakuSampai, batas.hariIni), sql`${anggota.berlakuSampai} is null`));
  if (opsi.filter === "segera_berakhir") syarat.push(gte(anggota.berlakuSampai, batas.hariIni), lte(anggota.berlakuSampai, batas.batasSegera));
  if (opsi.filter === "aktif") syarat.push(gt(anggota.berlakuSampai, batas.batasSegera));
  const q = opsi.q?.trim();
  if (q) {
    const pola = `%${escapeLike(q)}%`;
    syarat.push(or(like(anggota.nama, pola), like(anggota.email, pola), like(anggota.institusi, pola), like(anggota.nomorAnggota, pola)));
  }
  return and(...syarat) as SQL;
}

const kolomBarisAnggota = {
  id: anggota.id,
  nomorAnggota: anggota.nomorAnggota,
  nama: anggota.nama,
  email: anggota.email,
  institusi: anggota.institusi,
  telepon: anggota.telepon,
  areaRiset: anggota.areaRiset,
  tampilDiDirektori: anggota.tampilDiDirektori,
  disetujuiPada: anggota.disetujuiPada,
  berlakuSampai: anggota.berlakuSampai,
};

function lengkapiAnggota(b: Omit<BarisAnggota, "status" | "areaRiset"> & { areaRiset: unknown }, sekarang: Date, ambang: number): BarisAnggota {
  return {
    ...b,
    areaRiset: bersihkanArea(b.areaRiset),
    status: b.berlakuSampai ? statusAnggota(b.berlakuSampai, sekarang, ambang) : "kedaluwarsa",
  };
}

export type OpsiDaftarAnggota = { q?: string; filter: FilterAnggota; urut: UrutAnggota; arah: Arah };

export async function daftarAnggota(opsi: OpsiDaftarAnggota & { halaman: number; ukuran: number }) {
  await connection();
  const db = getDb();
  const sekarang = new Date();
  const aturan = await aturanKeanggotaan();
  const batas = batasStatus(sekarang, aturan.ambangSegeraBerakhirHari);
  const where = syaratAnggota(opsi, batas);
  const kolom = KOLOM_URUT[opsi.urut];
  const urut = opsi.arah === "naik" ? [asc(kolom), asc(anggota.id)] : [desc(kolom), desc(anggota.id)];

  const [baris, [jumlah], [stat]] = await Promise.all([
    db
      .select(kolomBarisAnggota)
      .from(anggota)
      .where(where)
      .orderBy(...urut)
      .limit(opsi.ukuran)
      .offset((opsi.halaman - 1) * opsi.ukuran),
    db.select({ n: count() }).from(anggota).where(where),
    db
      .select({
        terdaftar: count(),
        aktif: sql<number>`sum(${anggota.berlakuSampai} >= ${batas.hariIni})`,
        segera: sql<number>`sum(${anggota.berlakuSampai} >= ${batas.hariIni} and ${anggota.berlakuSampai} <= ${batas.batasSegera})`,
        kedaluwarsa: sql<number>`sum(${anggota.berlakuSampai} < ${batas.hariIni} or ${anggota.berlakuSampai} is null)`,
        direktori: sql<number>`sum(${anggota.berlakuSampai} >= ${batas.hariIni} and ${anggota.tampilDiDirektori})`,
      })
      .from(anggota)
      .where(disetujui),
  ]);
  return {
    baris: baris.map((b) => lengkapiAnggota(b, sekarang, aturan.ambangSegeraBerakhirHari)),
    total: jumlah?.n ?? 0,
    statistik: {
      terdaftar: stat?.terdaftar ?? 0,
      aktif: Number(stat?.aktif ?? 0),
      segeraBerakhir: Number(stat?.segera ?? 0),
      kedaluwarsa: Number(stat?.kedaluwarsa ?? 0),
      diDirektori: Number(stat?.direktori ?? 0),
    },
    ambangHari: aturan.ambangSegeraBerakhirHari,
  };
}

/** Semua baris sesuai filter (tanpa pagination) untuk ekspor CSV. Dibatasi supaya memori tetap aman. */
export async function semuaAnggotaUntukEkspor(opsi: OpsiDaftarAnggota, batasBaris = 50_000): Promise<BarisAnggota[]> {
  await connection();
  const sekarang = new Date();
  const aturan = await aturanKeanggotaan();
  const where = syaratAnggota(opsi, batasStatus(sekarang, aturan.ambangSegeraBerakhirHari));
  const kolom = KOLOM_URUT[opsi.urut];
  const baris = await getDb()
    .select(kolomBarisAnggota)
    .from(anggota)
    .where(where)
    .orderBy(opsi.arah === "naik" ? asc(kolom) : desc(kolom), asc(anggota.id))
    .limit(batasBaris);
  return baris.map((b) => lengkapiAnggota(b, sekarang, aturan.ambangSegeraBerakhirHari));
}

export async function detailAnggota(id: number) {
  await connection();
  const db = getDb();
  const sekarang = new Date();
  const aturan = await aturanKeanggotaan();
  const [a] = await db
    .select({ ...kolomBarisAnggota, profilSingkat: anggota.profilSingkat, fotoPath: anggota.fotoPath, disetujuiOleh: penggunaAdmin.nama })
    .from(anggota)
    .leftJoin(penggunaAdmin, eq(penggunaAdmin.id, anggota.disetujuiOleh))
    .where(and(eq(anggota.id, id), disetujui));
  if (!a) return null;
  const riwayat = await db
    .select({ id: pembayaran.id, jenis: pembayaran.jenis, jumlah: pembayaran.jumlah, status: pembayaran.status, dibuatPada: pembayaran.dibuatPada })
    .from(pembayaran)
    .where(eq(pembayaran.anggotaId, id))
    .orderBy(desc(pembayaran.dibuatPada), desc(pembayaran.id));
  return { ...lengkapiAnggota(a, sekarang, aturan.ambangSegeraBerakhirHari), profilSingkat: a.profilSingkat, foto: await berkas(a.fotoPath), disetujuiOleh: a.disetujuiOleh, riwayat };
}

// ---------------------------------------------------------------------------------------------------------------
// B9 Invoice
// ---------------------------------------------------------------------------------------------------------------

export type BarisPembayaran = {
  id: number;
  anggotaId: number;
  nama: string;
  email: string;
  nomorAnggota: string | null;
  jenis: "daftar" | "perpanjang";
  jumlah: number;
  status: "menunggu" | "diterima" | "ditolak";
  dibuatPada: Date;
  diperiksaPada: Date | null;
};

const kolomBarisPembayaran = {
  id: pembayaran.id,
  anggotaId: pembayaran.anggotaId,
  nama: anggota.nama,
  email: anggota.email,
  nomorAnggota: anggota.nomorAnggota,
  jenis: pembayaran.jenis,
  jumlah: pembayaran.jumlah,
  status: pembayaran.status,
  dibuatPada: pembayaran.dibuatPada,
  diperiksaPada: pembayaran.diperiksaPada,
};

function syaratPembayaran(opsi: { filter: FilterInvoice }): SQL | undefined {
  if (opsi.filter === "daftar" || opsi.filter === "perpanjang") return eq(pembayaran.jenis, opsi.filter);
  if (opsi.filter === "menunggu" || opsi.filter === "ditolak") return eq(pembayaran.status, opsi.filter);
  return undefined;
}

export async function daftarPembayaran(opsi: { filter: FilterInvoice; halaman: number; ukuran: number }) {
  await connection();
  const db = getDb();
  const sekarang = new Date();
  const awalBulan = awalBulanJakarta(sekarang);
  const where = syaratPembayaran(opsi);
  // Menunggu dulu (perlu tindakan), lalu terbaru.
  const [baris, [jumlah], [stat]] = await Promise.all([
    db
      .select(kolomBarisPembayaran)
      .from(pembayaran)
      .innerJoin(anggota, eq(anggota.id, pembayaran.anggotaId))
      .where(where)
      .orderBy(sql`${pembayaran.status} = 'menunggu' desc`, desc(pembayaran.dibuatPada), desc(pembayaran.id))
      .limit(opsi.ukuran)
      .offset((opsi.halaman - 1) * opsi.ukuran),
    db.select({ n: count() }).from(pembayaran).innerJoin(anggota, eq(anggota.id, pembayaran.anggotaId)).where(where),
    db
      .select({
        terkumpul: sum(sql`case when ${pembayaran.status} = 'diterima' and ${pembayaran.diperiksaPada} >= ${awalBulan} then ${pembayaran.jumlah} else 0 end`),
        lunas: sql<number>`sum(${pembayaran.status} = 'diterima' and ${pembayaran.diperiksaPada} >= ${awalBulan})`,
        menunggu: sql<number>`sum(${pembayaran.status} = 'menunggu')`,
        terlama: sql<unknown>`min(case when ${pembayaran.status} = 'menunggu' then ${pembayaran.dibuatPada} end)`,
        perpanjang: sql<number>`sum(${pembayaran.jenis} = 'perpanjang' and ${pembayaran.dibuatPada} >= ${awalBulan})`,
        ditolak: sql<number>`sum(${pembayaran.status} = 'ditolak' and ${pembayaran.diperiksaPada} >= ${awalBulan})`,
      })
      .from(pembayaran),
  ]);
  const terlama = keWaktu(stat?.terlama);
  return {
    baris: baris as BarisPembayaran[],
    total: jumlah?.n ?? 0,
    statistik: {
      terkumpulBulanIni: Number(stat?.terkumpul ?? 0),
      lunasBulanIni: Number(stat?.lunas ?? 0),
      menunggu: Number(stat?.menunggu ?? 0),
      terlamaHari: terlama ? hariSejak(terlama, sekarang) : null,
      perpanjanganBulanIni: Number(stat?.perpanjang ?? 0),
      ditolakBulanIni: Number(stat?.ditolak ?? 0),
    },
  };
}

export async function semuaPembayaranUntukEkspor(opsi: { filter: FilterInvoice }, batasBaris = 50_000): Promise<BarisPembayaran[]> {
  await connection();
  const baris = await getDb()
    .select(kolomBarisPembayaran)
    .from(pembayaran)
    .innerJoin(anggota, eq(anggota.id, pembayaran.anggotaId))
    .where(syaratPembayaran(opsi))
    .orderBy(desc(pembayaran.dibuatPada), desc(pembayaran.id))
    .limit(batasBaris);
  return baris as BarisPembayaran[];
}

export async function detailPembayaran(id: number) {
  await connection();
  const db = getDb();
  const [b] = await db
    .select({
      ...kolomBarisPembayaran,
      buktiPath: pembayaran.buktiPath,
      catatan: pembayaran.catatan,
      statusAnggota: anggota.statusPendaftaran,
      institusi: anggota.institusi,
      berlakuSampai: anggota.berlakuSampai,
      diperiksaOleh: penggunaAdmin.nama,
    })
    .from(pembayaran)
    .innerJoin(anggota, eq(anggota.id, pembayaran.anggotaId))
    .leftJoin(penggunaAdmin, eq(penggunaAdmin.id, pembayaran.diperiksaOleh))
    .where(eq(pembayaran.id, id));
  if (!b) return null;
  return { ...b, bukti: await berkas(b.buktiPath) };
}


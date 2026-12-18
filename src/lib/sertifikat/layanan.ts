// Layanan server daftar webinar (N4), kehadiran (B3), klaim (N6), penerbitan dan verifikasi sertifikat (H3), kartu
// anggota (N5). Semua fungsi menerima `db` supaya bisa diuji di database uji. Perubahan data berjalan dalam transaksi
// bersama log auditnya; email dan PDF dibuat pemanggil SETELAH transaksi selesai (transaksi bisa diulang).
import "server-only";
import { and, asc, count, desc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { anggota, kegiatan, pendaftarKegiatan, sertifikat } from "@/db/schema";
import { jalankanTransaksi, type Transaksi } from "@/db/transaksi";
import { GagalKeputusan } from "@/lib/admin/keputusan";
import { AKSI_AUDIT, catatAudit } from "@/lib/audit";
import { bukaTandaTangan, tandaTangani } from "@/lib/auth/token";
import { bacaBerkasPrivat } from "@/lib/berkas-privat";
import { tanggalJakarta } from "@/lib/domain/tanggal";
import { getRahasiaSesi, getSiteUrl } from "@/lib/env";
import { buatKartuPdf } from "@/lib/pdf/kartu";
import { buatSertifikatPdf } from "@/lib/pdf/sertifikat";
import { bacaAturanKeanggotaan } from "@/lib/pengaturan-db";
import { statusPendaftaranKegiatan, type JenisKegiatan, type StatusPendaftaranKegiatan } from "@/lib/publik/kegiatan";
import {
  anggotaAktif,
  buatKodeAcak,
  buatKodeSertifikat,
  putuskanKlaim,
  statusSertifikatPeserta,
  type HasilKlaim,
  type IsianDaftarWebinar,
  type StatusSertifikatPeserta,
} from "./aturan";

type DbAtauTx = Db | Transaksi;

/** True bila galat (atau penyebabnya) adalah pelanggaran UNIQUE MySQL. */
function galatDuplikat(e: unknown): boolean {
  for (let g: unknown = e, i = 0; g && typeof g === "object" && i < 5; i++) {
    if ((g as { errno?: unknown }).errno === 1062) return true;
    g = (g as { cause?: unknown }).cause;
  }
  return false;
}

/** Anggota yang disetujui dengan email ini (email disimpan huruf kecil), atau null. */
async function anggotaDenganEmail(db: DbAtauTx, email: string) {
  const [a] = await db
    .select({
      id: anggota.id,
      nama: anggota.nama,
      nomorAnggota: anggota.nomorAnggota,
      statusPendaftaran: anggota.statusPendaftaran,
      berlakuSampai: anggota.berlakuSampai,
    })
    .from(anggota)
    .where(eq(anggota.email, email.toLowerCase()))
    .limit(1);
  return a ?? null;
}

// ---------------------------------------------------------------------------------------------------------------
// N4 Daftar webinar
// ---------------------------------------------------------------------------------------------------------------

/** Pendaftaran tidak bisa diproses karena keadaan kegiatan; pesannya aman ditampilkan ke pengunjung. */
export class GagalDaftar extends Error {}

const PESAN_STATUS: Record<Exclude<StatusPendaftaranKegiatan, "dibuka">, string> = {
  penuh: "Kuota peserta webinar ini sudah terisi.",
  ditutup: "Pendaftaran webinar ini sudah ditutup.",
  selesai: "Webinar ini sudah selesai.",
};

export type HasilDaftarWebinar = {
  /** "sudah" = email ini sudah terdaftar sebelumnya (data lama tidak ditimpa; konfirmasi dikirim ulang). */
  status: "baru" | "sudah";
  pendaftarId: number;
  kegiatan: { id: number; slug: string; judul: string; mulai: Date; selesai: Date | null; lokasiAtauTautan: string | null };
  /** Terisi bila email cocok dengan anggota aktif. */
  anggota: { nomor: string; berlakuSampai: string } | null;
  sudahTelegram: boolean;
};

/**
 * Daftarkan email ke webinar. Baris kegiatan dikunci (FOR UPDATE) supaya kuota tidak terlampaui oleh pendaftar
 * bersamaan. Email yang sudah terdaftar tidak menimpa data lama (siapa pun bisa mengetik email orang lain).
 */
export async function daftarWebinar(
  db: Db,
  a: { slug: string; isian: IsianDaftarWebinar; sekarang?: Date },
): Promise<HasilDaftarWebinar> {
  const sekarang = a.sekarang ?? new Date();
  const email = a.isian.email.toLowerCase();
  return jalankanTransaksi(db, async (tx) => {
    const [k] = await tx
      .select({
        id: kegiatan.id,
        slug: kegiatan.slug,
        judul: kegiatan.judul,
        jenis: kegiatan.jenis,
        status: kegiatan.status,
        mulai: kegiatan.mulai,
        selesai: kegiatan.selesai,
        kuota: kegiatan.kuota,
        pendaftaranDitutup: kegiatan.pendaftaranDitutup,
        lokasiAtauTautan: kegiatan.lokasiAtauTautan,
      })
      .from(kegiatan)
      .where(eq(kegiatan.slug, a.slug))
      .for("update");
    if (!k || k.status !== "terbit" || k.jenis !== "webinar") throw new GagalDaftar("Webinar tidak ditemukan.");

    const ang = await anggotaDenganEmail(tx, email);
    const aktif = ang && anggotaAktif(ang, tanggalJakarta(sekarang)) && ang.nomorAnggota && ang.berlakuSampai;
    const infoAnggota = aktif ? { nomor: ang.nomorAnggota!, berlakuSampai: ang.berlakuSampai! } : null;
    const infoKegiatan = { id: k.id, slug: k.slug, judul: k.judul, mulai: k.mulai, selesai: k.selesai, lokasiAtauTautan: k.lokasiAtauTautan };

    const [lama] = await tx
      .select({ id: pendaftarKegiatan.id, sudahTelegram: pendaftarKegiatan.sudahTelegram })
      .from(pendaftarKegiatan)
      .where(and(eq(pendaftarKegiatan.kegiatanId, k.id), eq(pendaftarKegiatan.email, email)))
      .limit(1);
    if (lama) {
      if (sudahLewatAkhir(k, sekarang)) throw new GagalDaftar(PESAN_STATUS.selesai);
      return { status: "sudah", pendaftarId: lama.id, kegiatan: infoKegiatan, anggota: infoAnggota, sudahTelegram: !!lama.sudahTelegram };
    }

    const [n] = await tx.select({ n: count() }).from(pendaftarKegiatan).where(eq(pendaftarKegiatan.kegiatanId, k.id));
    const st = statusPendaftaranKegiatan(k, n?.n ?? 0, sekarang);
    if (st !== "dibuka") throw new GagalDaftar(PESAN_STATUS[st]);

    const [baru] = await tx
      .insert(pendaftarKegiatan)
      .values({
        kegiatanId: k.id,
        nama: a.isian.nama,
        email,
        institusi: a.isian.institusi,
        telepon: a.isian.telepon,
        sudahTelegram: a.isian.telegram === "sudah",
        anggotaId: aktif ? ang.id : null,
      })
      .$returningId();
    return { status: "baru", pendaftarId: baru!.id, kegiatan: infoKegiatan, anggota: infoAnggota, sudahTelegram: a.isian.telegram === "sudah" };
  });
}

function sudahLewatAkhir(k: { mulai: Date; selesai: Date | null }, sekarang: Date): boolean {
  return (k.selesai ?? k.mulai).getTime() < sekarang.getTime();
}

// ---------------------------------------------------------------------------------------------------------------
// B3 Kehadiran dan sertifikat
// ---------------------------------------------------------------------------------------------------------------

export type PesertaKehadiran = {
  id: number;
  nama: string;
  email: string;
  institusi: string | null;
  telepon: string | null;
  sudahTelegram: boolean | null;
  hadir: boolean;
  hadirPada: Date | null;
  dibuatPada: Date;
  anggotaAktif: boolean;
  nomorAnggota: string | null;
  kodeSertifikat: string | null;
  statusSertifikat: StatusSertifikatPeserta;
};

export type KegiatanKehadiran = {
  id: number;
  judul: string;
  jenis: JenisKegiatan;
  mulai: Date;
  sertifikatAktif: boolean;
};

/** Kegiatan + semua pendaftarnya dengan status anggota dan sertifikat (B3). Null bila kegiatan tidak ada. */
export async function dataKehadiran(
  db: Db,
  kegiatanId: number,
  sekarang: Date = new Date(),
): Promise<{ kegiatan: KegiatanKehadiran; peserta: PesertaKehadiran[] } | null> {
  const [k] = await db
    .select({ id: kegiatan.id, judul: kegiatan.judul, jenis: kegiatan.jenis, mulai: kegiatan.mulai, sertifikatAktif: kegiatan.sertifikatAktif })
    .from(kegiatan)
    .where(eq(kegiatan.id, kegiatanId))
    .limit(1);
  if (!k) return null;
  const hariIni = tanggalJakarta(sekarang);
  const baris = await db
    .select({
      id: pendaftarKegiatan.id,
      nama: pendaftarKegiatan.nama,
      email: pendaftarKegiatan.email,
      institusi: pendaftarKegiatan.institusi,
      telepon: pendaftarKegiatan.telepon,
      sudahTelegram: pendaftarKegiatan.sudahTelegram,
      hadir: pendaftarKegiatan.hadir,
      hadirPada: pendaftarKegiatan.hadirPada,
      dibuatPada: pendaftarKegiatan.dibuatPada,
      statusPendaftaran: anggota.statusPendaftaran,
      berlakuSampai: anggota.berlakuSampai,
      nomorAnggota: anggota.nomorAnggota,
      kodeSertifikat: sertifikat.kode,
    })
    .from(pendaftarKegiatan)
    .leftJoin(anggota, eq(anggota.email, pendaftarKegiatan.email))
    .leftJoin(sertifikat, eq(sertifikat.pendaftarKegiatanId, pendaftarKegiatan.id))
    .where(eq(pendaftarKegiatan.kegiatanId, k.id))
    .orderBy(asc(pendaftarKegiatan.nama), asc(pendaftarKegiatan.id));
  const peserta = baris.map((b): PesertaKehadiran => {
    const aktif = b.statusPendaftaran ? anggotaAktif({ statusPendaftaran: b.statusPendaftaran, berlakuSampai: b.berlakuSampai }, hariIni) : false;
    return {
      id: b.id,
      nama: b.nama,
      email: b.email,
      institusi: b.institusi,
      telepon: b.telepon,
      sudahTelegram: b.sudahTelegram,
      hadir: b.hadir,
      hadirPada: b.hadirPada,
      dibuatPada: b.dibuatPada,
      anggotaAktif: aktif,
      nomorAnggota: aktif ? b.nomorAnggota : null,
      kodeSertifikat: b.kodeSertifikat,
      statusSertifikat: statusSertifikatPeserta({ punyaSertifikat: !!b.kodeSertifikat, anggotaAktif: aktif, hadir: b.hadir, sertifikatAktif: k.sertifikatAktif }),
    };
  });
  return { kegiatan: k, peserta };
}

/** Pilihan kegiatan di B3 (tanpa ?kegiatan): kegiatan yang punya pendaftar atau berjenis webinar, terbaru dulu. */
export async function daftarKegiatanKehadiran(db: Db): Promise<Array<KegiatanKehadiran & { pendaftar: number; hadir: number; terbit: number }>> {
  return db
    .select({
      id: kegiatan.id,
      judul: kegiatan.judul,
      jenis: kegiatan.jenis,
      mulai: kegiatan.mulai,
      sertifikatAktif: kegiatan.sertifikatAktif,
      pendaftar: sql<number>`cast(count(${pendaftarKegiatan.id}) as unsigned)`.mapWith(Number),
      hadir: sql<number>`cast(coalesce(sum(${pendaftarKegiatan.hadir}), 0) as unsigned)`.mapWith(Number),
      terbit: sql<number>`cast(count(${sertifikat.id}) as unsigned)`.mapWith(Number),
    })
    .from(kegiatan)
    .leftJoin(pendaftarKegiatan, eq(pendaftarKegiatan.kegiatanId, kegiatan.id))
    .leftJoin(sertifikat, eq(sertifikat.pendaftarKegiatanId, pendaftarKegiatan.id))
    .where(sql`${kegiatan.jenis} = 'webinar' or ${pendaftarKegiatan.id} is not null`)
    .groupBy(kegiatan.id)
    .orderBy(desc(kegiatan.mulai), desc(kegiatan.id))
    .limit(200);
}

/**
 * Tandai hadir / tidak hadir untuk beberapa pendaftar sebuah kegiatan. Pendaftar yang sertifikatnya sudah terbit
 * tidak bisa dibatalkan kehadirannya (sertifikat yang sudah beredar harus tetap konsisten dengan data).
 */
export async function tandaiKehadiran(
  db: Db,
  a: { kegiatanId: number; pendaftarIds: number[]; hadir: boolean; adminId: number; sekarang?: Date },
): Promise<{ berubah: number }> {
  const sekarang = a.sekarang ?? new Date();
  const ids = [...new Set(a.pendaftarIds)];
  if (ids.length === 0) throw new GagalKeputusan("Pilih minimal satu peserta.");
  return jalankanTransaksi(db, async (tx) => {
    const baris = await tx
      .select({ id: pendaftarKegiatan.id, hadir: pendaftarKegiatan.hadir, kode: sertifikat.kode })
      .from(pendaftarKegiatan)
      .leftJoin(sertifikat, eq(sertifikat.pendaftarKegiatanId, pendaftarKegiatan.id))
      .where(and(eq(pendaftarKegiatan.kegiatanId, a.kegiatanId), inArray(pendaftarKegiatan.id, ids)))
      .for("update");
    if (baris.length !== ids.length) throw new GagalKeputusan("Sebagian peserta tidak ditemukan di kegiatan ini. Muat ulang halaman.");
    if (!a.hadir && baris.some((b) => b.kode)) {
      throw new GagalKeputusan("Kehadiran peserta yang sertifikatnya sudah terbit tidak bisa dibatalkan.");
    }
    const ubah = baris.filter((b) => b.hadir !== a.hadir).map((b) => b.id);
    if (ubah.length) {
      await tx
        .update(pendaftarKegiatan)
        .set({ hadir: a.hadir, hadirPada: a.hadir ? sekarang : null })
        .where(inArray(pendaftarKegiatan.id, ubah));
      await catatAudit(a.adminId, AKSI_AUDIT.kehadiranTandai, `kegiatan:${a.kegiatanId}`, { hadir: a.hadir, jumlah: ubah.length }, tx);
    }
    return { berubah: ubah.length };
  });
}

export type SertifikatTerbit = {
  kode: string;
  nama: string;
  email: string;
  nomorAnggota: string;
  pendaftarId: number;
};

/** Sisipkan sertifikat dengan kode acak baru; kode bentrok (sangat jarang) diulang dengan kode lain. */
async function sisipkanSertifikat(tx: Transaksi, pendaftarId: number, sekarang: Date, acak?: () => string): Promise<string> {
  for (let i = 0; i < 5; i++) {
    const kode = acak ? acak() : buatKodeSertifikat();
    try {
      await tx.insert(sertifikat).values({ kode, pendaftarKegiatanId: pendaftarId, terbitPada: sekarang });
      return kode;
    } catch (e) {
      // Bentrok di pendaftar_kegiatan_id tidak terjadi di sini: baris pendaftar sudah dikunci dan diperiksa dulu.
      if (!galatDuplikat(e)) throw e;
    }
  }
  throw new Error("Gagal membuat kode sertifikat unik.");
}

/**
 * "Terbitkan untuk anggota yang hadir" (B3): sertifikat untuk semua peserta hadir yang anggota aktif dan belum
 * punya sertifikat. Mengembalikan daftar yang baru terbit (untuk dikirimi email).
 */
export async function terbitkanUntukYangHadir(
  db: Db,
  a: { kegiatanId: number; adminId: number; sekarang?: Date },
): Promise<SertifikatTerbit[]> {
  const sekarang = a.sekarang ?? new Date();
  const hariIni = tanggalJakarta(sekarang);
  return jalankanTransaksi(db, async (tx) => {
    const [k] = await tx
      .select({ id: kegiatan.id, sertifikatAktif: kegiatan.sertifikatAktif })
      .from(kegiatan)
      .where(eq(kegiatan.id, a.kegiatanId))
      .for("update");
    if (!k) throw new GagalKeputusan("Kegiatan tidak ditemukan.");
    if (!k.sertifikatAktif) throw new GagalKeputusan("Sertifikat tidak diaktifkan untuk kegiatan ini.");
    const calon = await tx
      .select({
        id: pendaftarKegiatan.id,
        email: pendaftarKegiatan.email,
        anggotaId: anggota.id,
        nama: anggota.nama,
        nomorAnggota: anggota.nomorAnggota,
        statusPendaftaran: anggota.statusPendaftaran,
        berlakuSampai: anggota.berlakuSampai,
      })
      .from(pendaftarKegiatan)
      .innerJoin(anggota, eq(anggota.email, pendaftarKegiatan.email))
      .leftJoin(sertifikat, eq(sertifikat.pendaftarKegiatanId, pendaftarKegiatan.id))
      .where(and(eq(pendaftarKegiatan.kegiatanId, k.id), eq(pendaftarKegiatan.hadir, true), isNull(sertifikat.id)))
      .for("update");
    const hasil: SertifikatTerbit[] = [];
    for (const c of calon) {
      if (!anggotaAktif(c, hariIni) || !c.nomorAnggota) continue;
      await tx.update(pendaftarKegiatan).set({ anggotaId: c.anggotaId }).where(eq(pendaftarKegiatan.id, c.id));
      const kode = await sisipkanSertifikat(tx, c.id, sekarang);
      hasil.push({ kode, nama: c.nama, email: c.email, nomorAnggota: c.nomorAnggota, pendaftarId: c.id });
    }
    if (hasil.length) {
      await catatAudit(a.adminId, AKSI_AUDIT.sertifikatTerbit, `kegiatan:${k.id}`, { jumlah: hasil.length }, tx);
    }
    return hasil;
  });
}

// ---------------------------------------------------------------------------------------------------------------
// N6 Klaim sertifikat
// ---------------------------------------------------------------------------------------------------------------

/** Batas lama: webinar yang bisa diklaim adalah yang sudah dimulai dalam 365 hari terakhir. */
export const HARI_KLAIM = 365;

export type KegiatanKlaim = { id: number; judul: string; mulai: Date };

/** Pilihan "Webinar" di N6: webinar terbit, sertifikat aktif, sudah dimulai, paling lama HARI_KLAIM hari lalu. */
export async function kegiatanBisaDiklaim(db: Db, sekarang: Date = new Date()): Promise<KegiatanKlaim[]> {
  const batas = new Date(sekarang.getTime() - HARI_KLAIM * 86_400_000);
  return db
    .select({ id: kegiatan.id, judul: kegiatan.judul, mulai: kegiatan.mulai })
    .from(kegiatan)
    .where(
      and(
        eq(kegiatan.status, "terbit"),
        eq(kegiatan.jenis, "webinar"),
        eq(kegiatan.sertifikatAktif, true),
        lte(kegiatan.mulai, sekarang),
        gte(kegiatan.mulai, batas),
      ),
    )
    .orderBy(desc(kegiatan.mulai), desc(kegiatan.id))
    .limit(50);
}

export type HasilKlaimLengkap =
  | { hasil: "bukan-anggota" }
  | { hasil: "kedaluwarsa" }
  | { hasil: "belum-hadir" }
  | { hasil: "sudah-terbit" | "terbit"; kode: string; nama: string; email: string; judul: string };

/**
 * Klaim sertifikat (N6). Aturan di `putuskanKlaim`: hanya anggota AKTIF yang DITANDAI HADIR. Kode baru hanya dibuat
 * sekali per pendaftaran; klaim ulang mengembalikan "sudah-terbit" beserta kodenya (pemanggil tidak menampilkannya,
 * hanya mengirim ulang ke email pemiliknya).
 */
export async function klaimSertifikat(
  db: Db,
  a: { email: string; kegiatanId: number; sekarang?: Date; acak?: () => string },
): Promise<HasilKlaimLengkap> {
  const sekarang = a.sekarang ?? new Date();
  const email = a.email.toLowerCase();
  return jalankanTransaksi(db, async (tx) => {
    const [k] = await tx
      .select({ id: kegiatan.id, judul: kegiatan.judul, status: kegiatan.status, sertifikatAktif: kegiatan.sertifikatAktif, mulai: kegiatan.mulai })
      .from(kegiatan)
      .where(eq(kegiatan.id, a.kegiatanId))
      .limit(1);
    if (!k || k.status !== "terbit" || !k.sertifikatAktif || k.mulai.getTime() > sekarang.getTime()) {
      throw new GagalKeputusan("Webinar tidak ditemukan atau tidak menerbitkan sertifikat.");
    }
    const ang = await anggotaDenganEmail(tx, email);
    const [p] = await tx
      .select({ id: pendaftarKegiatan.id, hadir: pendaftarKegiatan.hadir })
      .from(pendaftarKegiatan)
      .where(and(eq(pendaftarKegiatan.kegiatanId, k.id), eq(pendaftarKegiatan.email, email)))
      .limit(1)
      .for("update");
    const [s] = p ? await tx.select({ kode: sertifikat.kode }).from(sertifikat).where(eq(sertifikat.pendaftarKegiatanId, p.id)).limit(1) : [];

    const hasil: HasilKlaim = putuskanKlaim({ anggota: ang, pendaftar: p ?? null, sudahTerbit: !!s, hariIni: tanggalJakarta(sekarang) });
    if (hasil === "bukan-anggota" || hasil === "kedaluwarsa" || hasil === "belum-hadir") return { hasil };
    const nama = ang!.nama;
    if (hasil === "sudah-terbit") return { hasil, kode: s!.kode, nama, email, judul: k.judul };

    await tx.update(pendaftarKegiatan).set({ anggotaId: ang!.id }).where(eq(pendaftarKegiatan.id, p!.id));
    const kode = await sisipkanSertifikat(tx, p!.id, sekarang, a.acak);
    await catatAudit(null, AKSI_AUDIT.sertifikatKlaim, `sertifikat:${kode}`, { kegiatan: k.id }, tx);
    return { hasil, kode, nama, email, judul: k.judul };
  });
}

// ---------------------------------------------------------------------------------------------------------------
// H3 Verifikasi dan data PDF
// ---------------------------------------------------------------------------------------------------------------

export type DetailSertifikat = {
  kode: string;
  nama: string;
  nomorAnggota: string | null;
  email: string;
  anggotaId: number | null;
  judulKegiatan: string;
  jenisKegiatan: string;
  tanggalKegiatan: Date;
  terbitPada: Date;
};

/** Sertifikat dengan kode baku ("SERT-XXXXXXXXXX"), atau null. Nama diambil dari data anggota (bila masih ada). */
export async function sertifikatDenganKode(db: Db, kode: string): Promise<DetailSertifikat | null> {
  const [r] = await db
    .select({
      kode: sertifikat.kode,
      terbitPada: sertifikat.terbitPada,
      namaPendaftar: pendaftarKegiatan.nama,
      email: pendaftarKegiatan.email,
      anggotaId: anggota.id,
      namaAnggota: anggota.nama,
      nomorAnggota: anggota.nomorAnggota,
      judul: kegiatan.judul,
      jenis: kegiatan.jenis,
      mulai: kegiatan.mulai,
    })
    .from(sertifikat)
    .innerJoin(pendaftarKegiatan, eq(pendaftarKegiatan.id, sertifikat.pendaftarKegiatanId))
    .innerJoin(kegiatan, eq(kegiatan.id, pendaftarKegiatan.kegiatanId))
    .leftJoin(anggota, eq(anggota.id, pendaftarKegiatan.anggotaId))
    .where(eq(sertifikat.kode, kode))
    .limit(1);
  if (!r) return null;
  return {
    kode: r.kode,
    nama: r.namaAnggota ?? r.namaPendaftar,
    nomorAnggota: r.nomorAnggota,
    email: r.email,
    anggotaId: r.anggotaId,
    judulKegiatan: r.judul,
    jenisKegiatan: r.jenis,
    tanggalKegiatan: r.mulai,
    terbitPada: r.terbitPada,
  };
}

/** Sertifikat milik seorang anggota (halaman anggota), terbaru dulu. */
export async function sertifikatAnggota(db: Db, anggotaId: number): Promise<Array<{ kode: string; judul: string; tanggal: Date; terbitPada: Date }>> {
  return db
    .select({ kode: sertifikat.kode, judul: kegiatan.judul, tanggal: kegiatan.mulai, terbitPada: sertifikat.terbitPada })
    .from(sertifikat)
    .innerJoin(pendaftarKegiatan, eq(pendaftarKegiatan.id, sertifikat.pendaftarKegiatanId))
    .innerJoin(kegiatan, eq(kegiatan.id, pendaftarKegiatan.kegiatanId))
    .where(eq(pendaftarKegiatan.anggotaId, anggotaId))
    .orderBy(desc(kegiatan.mulai));
}

/** Penandatangan dokumen (nama, jabatan, PNG tanda tangan bila ada) dari Pengaturan. */
export async function penandatangan(db: Db): Promise<{ nama: string; jabatan: string; ttd: Uint8Array | null }> {
  const aturan = await bacaAturanKeanggotaan(db);
  const ttd = aturan.penandatangan.ttdPath ? await bacaBerkasPrivat(aturan.penandatangan.ttdPath) : null;
  return { nama: aturan.penandatangan.nama, jabatan: aturan.penandatangan.jabatan, ttd: ttd ? new Uint8Array(ttd) : null };
}

/** URL situs tanpa skema untuk dicetak ("inapr.org/sertifikat/SERT-..."). */
function tanpaSkema(url: string): string {
  return url.replace(/^https?:\/\//, "").replace(/\/$/, "");
}

export function urlVerifikasiSertifikat(kode: string): string {
  return `${getSiteUrl()}/sertifikat/${kode}`;
}

/** PDF sertifikat siap kirim. */
export async function pdfSertifikat(db: Db, d: DetailSertifikat): Promise<Uint8Array> {
  const url = urlVerifikasiSertifikat(d.kode);
  return buatSertifikatPdf({
    nama: d.nama,
    nomorAnggota: d.nomorAnggota ?? "-",
    judulKegiatan: d.judulKegiatan,
    jenisKegiatan: d.jenisKegiatan,
    tanggalKegiatan: d.tanggalKegiatan,
    kode: d.kode,
    urlVerifikasi: url,
    teksUrl: tanpaSkema(url),
    penandatangan: await penandatangan(db),
  });
}

// ---------------------------------------------------------------------------------------------------------------
// N5 Kartu anggota
// ---------------------------------------------------------------------------------------------------------------

/** Kode QR kartu anggota; dibuat (acak, unik) saat pertama kali dibutuhkan. */
export async function kodeKartu(db: Db, anggotaId: number): Promise<string> {
  for (let i = 0; i < 5; i++) {
    const [a] = await db.select({ kode: anggota.kodeVerifikasi }).from(anggota).where(eq(anggota.id, anggotaId)).limit(1);
    if (!a) throw new GagalKeputusan("Anggota tidak ditemukan.");
    if (a.kode) return a.kode;
    try {
      await db
        .update(anggota)
        .set({ kodeVerifikasi: buatKodeAcak() })
        .where(and(eq(anggota.id, anggotaId), isNull(anggota.kodeVerifikasi)));
    } catch (e) {
      if (!galatDuplikat(e)) throw e;
    }
  }
  throw new Error("Gagal membuat kode kartu unik.");
}

export function urlCekKartu(kode: string): string {
  return `${getSiteUrl()}/anggota/cek/${kode}`;
}

/** PDF kartu anggota yang sudah disetujui; null bila belum punya nomor/masa berlaku. */
export async function pdfKartu(db: Db, anggotaId: number): Promise<{ pdf: Uint8Array; nomor: string } | null> {
  const [a] = await db
    .select({
      nama: anggota.nama,
      institusi: anggota.institusi,
      nomorAnggota: anggota.nomorAnggota,
      berlakuSampai: anggota.berlakuSampai,
      fotoPath: anggota.fotoPath,
      status: anggota.statusPendaftaran,
    })
    .from(anggota)
    .where(eq(anggota.id, anggotaId))
    .limit(1);
  if (!a || a.status !== "disetujui" || !a.nomorAnggota || !a.berlakuSampai) return null;
  const kode = await kodeKartu(db, anggotaId);
  const foto = a.fotoPath ? await bacaBerkasPrivat(a.fotoPath) : null;
  const pdf = await buatKartuPdf({
    nama: a.nama,
    institusi: a.institusi,
    nomorAnggota: a.nomorAnggota,
    berlakuSampai: a.berlakuSampai,
    foto: foto ? new Uint8Array(foto) : null,
    penandatangan: await penandatangan(db),
    urlVerifikasi: urlCekKartu(kode),
  });
  return { pdf, nomor: a.nomorAnggota };
}

/** Halaman cek kartu (isi QR): hanya nama, nomor, dan masa berlaku. */
export async function cekKartu(
  db: Db,
  kode: string,
  sekarang: Date = new Date(),
): Promise<{ nama: string; nomorAnggota: string; berlakuSampai: string; aktif: boolean } | null> {
  const [a] = await db
    .select({ nama: anggota.nama, nomorAnggota: anggota.nomorAnggota, berlakuSampai: anggota.berlakuSampai, status: anggota.statusPendaftaran })
    .from(anggota)
    .where(eq(anggota.kodeVerifikasi, kode))
    .limit(1);
  if (!a || a.status !== "disetujui" || !a.nomorAnggota || !a.berlakuSampai) return null;
  return { nama: a.nama, nomorAnggota: a.nomorAnggota, berlakuSampai: a.berlakuSampai, aktif: anggotaAktif({ statusPendaftaran: a.status, berlakuSampai: a.berlakuSampai }, tanggalJakarta(sekarang)) };
}

// ---------------------------------------------------------------------------------------------------------------
// Token unduh tanpa masuk (setelah klaim berhasil)
// ---------------------------------------------------------------------------------------------------------------

const CAKUPAN_UNDUH = "unduh-sertifikat";
export const MENIT_TOKEN_UNDUH = 60;

/** Token bertanda tangan berisi kode + waktu kedaluwarsa. */
export function buatTokenUnduh(kode: string, sekarang: Date = new Date()): string {
  const habis = Math.floor(sekarang.getTime() / 1000) + MENIT_TOKEN_UNDUH * 60;
  return tandaTangani(`${kode}~${habis}`, getRahasiaSesi(), CAKUPAN_UNDUH);
}

/** Kode dari token yang sah dan belum kedaluwarsa, atau null. */
export function bukaTokenUnduh(token: string | null | undefined, sekarang: Date = new Date()): string | null {
  const isi = bukaTandaTangan(token ?? undefined, getRahasiaSesi(), CAKUPAN_UNDUH);
  if (!isi) return null;
  const [kode, habis] = isi.split("~");
  if (!kode || !habis || Number(habis) * 1000 < sekarang.getTime()) return null;
  return kode;
}

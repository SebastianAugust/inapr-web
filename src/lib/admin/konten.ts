// Tulis konten admin (B6 Kegiatan, B7 Berita, B8 Publikasi). Setiap simpan/hapus berjalan dalam satu transaksi
// bersama log auditnya. Berkas: yang baru ditulis SEBELUM transaksi dan dihapus lagi bila transaksi gagal; yang lama
// (diganti atau dihapus) baru dibuang SETELAH transaksi berhasil, sehingga DB tidak pernah menunjuk berkas hilang.
//
// Slug: dibuat otomatis dari judul dan dijamin unik (akhiran -2, -3, ...). Slug ikut berubah bila judul diubah
// selama konten masih draf; setelah pernah terbit slug tetap, supaya tautan yang sudah dibagikan tidak rusak.
import "server-only";
import { and, count, eq, like, ne, or } from "drizzle-orm";
import type { Db } from "@/db";
import { berita, kegiatan, pendaftarKegiatan, publikasi } from "@/db/schema";
import { jalankanTransaksi, type Transaksi } from "@/db/transaksi";
import { AKSI_AUDIT, catatAudit, type AksiAudit } from "@/lib/audit";
import { hapusBerkasPublik, simpanBerkasPublik, type FolderPublik } from "@/lib/berkas-publik";
import { escapeLike } from "@/lib/publik/direktori";
import { GagalKeputusan } from "./keputusan";
import { buatSlug, pilihSlugUnik, ringkasanDariIsi, type DataBerita, type DataKegiatan, type DataPublikasi } from "./konten-aturan";
import type { BerkasMasuk } from "./unggah-admin";

/** Perubahan berkas dari formulir: berkas baru (sudah diperiksa), atau hapus berkas lama. */
export type UbahBerkas = { baru: BerkasMasuk | null; hapus: boolean };

type TabelSlug = typeof kegiatan | typeof berita;

async function slugUnik(tx: Transaksi, tabel: TabelSlug, dasar: string, kecualiId: number | null): Promise<string> {
  const syarat = or(eq(tabel.slug, dasar), like(tabel.slug, `${escapeLike(dasar)}-%`));
  const baris = await tx
    .select({ slug: tabel.slug })
    .from(tabel)
    .where(kecualiId === null ? syarat : and(syarat, ne(tabel.id, kecualiId)));
  return pilihSlugUnik(dasar, new Set(baris.map((b) => b.slug)));
}

/**
 * Jalankan penulisan dengan penanganan berkas: berkas baru ditulis dulu, `kerja` menerima path-nya (atau undefined
 * bila tidak berubah, null bila dihapus) dan mengembalikan path lama yang perlu dibuang.
 */
async function denganBerkas<T extends { berkasLama: string | null }>(
  folder: FolderPublik,
  berkas: UbahBerkas,
  kerja: (pathBaru: string | null | undefined) => Promise<T>,
): Promise<T> {
  const pathBaru = berkas.baru ? await simpanBerkasPublik(berkas.baru.isi, folder, berkas.baru.jenis) : undefined;
  let hasil: T;
  try {
    hasil = await kerja(pathBaru ?? (berkas.hapus ? null : undefined));
  } catch (e) {
    await hapusBerkasPublik(pathBaru);
    throw e;
  }
  await hapusBerkasPublik(hasil.berkasLama);
  return hasil;
}

function aksiSimpan(jenis: "kegiatan" | "berita" | "publikasi", baru: boolean, statusLama: string | null, statusBaru: string): AksiAudit {
  if (baru) return `${jenis}.buat`;
  return statusLama !== "terbit" && statusBaru === "terbit" ? `${jenis}.terbit` : `${jenis}.ubah`;
}

// ---------------------------------------------------------------------------------------------------------------
// Kegiatan
// ---------------------------------------------------------------------------------------------------------------

export async function simpanKegiatan(
  db: Db,
  a: { id: number | null; adminId: number; data: DataKegiatan; gambar: UbahBerkas },
): Promise<{ id: number; slug: string }> {
  return denganBerkas("kegiatan", a.gambar, (gambarBaru) =>
    jalankanTransaksi(db, async (tx) => {
      const nilai = {
        judul: a.data.judul,
        jenis: a.data.jenis,
        mulai: a.data.mulai,
        lokasiAtauTautan: a.data.lokasiAtauTautan,
        deskripsi: a.data.deskripsi,
        kuota: a.data.kuota,
        tampilDiBeranda: a.data.tampilDiBeranda,
        sertifikatAktif: a.data.sertifikatAktif,
        status: a.data.status,
        ...(gambarBaru !== undefined ? { gambarPath: gambarBaru } : {}),
      };
      if (a.id === null) {
        const slug = await slugUnik(tx, kegiatan, buatSlug(a.data.judul, "kegiatan"), null);
        const [r] = await tx.insert(kegiatan).values({ ...nilai, slug }).$returningId();
        if (!r) throw new Error("Gagal menyimpan kegiatan.");
        await catatAudit(a.adminId, aksiSimpan("kegiatan", true, null, a.data.status), `kegiatan:${r.id}`, { judul: a.data.judul, status: a.data.status }, tx);
        return { id: r.id, slug, berkasLama: null };
      }
      const [lama] = await tx
        .select({ judul: kegiatan.judul, slug: kegiatan.slug, status: kegiatan.status, gambarPath: kegiatan.gambarPath })
        .from(kegiatan)
        .where(eq(kegiatan.id, a.id))
        .limit(1)
        .for("update");
      if (!lama) throw new GagalKeputusan("Kegiatan tidak ditemukan. Mungkin sudah dihapus.");
      const slug =
        lama.status === "draf" && lama.judul !== a.data.judul ? await slugUnik(tx, kegiatan, buatSlug(a.data.judul, "kegiatan"), a.id) : lama.slug;
      await tx.update(kegiatan).set({ ...nilai, slug }).where(eq(kegiatan.id, a.id));
      await catatAudit(
        a.adminId,
        aksiSimpan("kegiatan", false, lama.status, a.data.status),
        `kegiatan:${a.id}`,
        { judul: a.data.judul, status: a.data.status },
        tx,
      );
      return { id: a.id, slug, berkasLama: gambarBaru !== undefined ? lama.gambarPath : null };
    }),
  );
}

export async function hapusKegiatan(db: Db, a: { id: number; adminId: number }): Promise<void> {
  const { berkasLama } = await jalankanTransaksi(db, async (tx) => {
    const [lama] = await tx
      .select({ judul: kegiatan.judul, gambarPath: kegiatan.gambarPath })
      .from(kegiatan)
      .where(eq(kegiatan.id, a.id))
      .limit(1)
      .for("update");
    if (!lama) throw new GagalKeputusan("Kegiatan tidak ditemukan. Mungkin sudah dihapus.");
    const [{ n } = { n: 0 }] = await tx.select({ n: count() }).from(pendaftarKegiatan).where(eq(pendaftarKegiatan.kegiatanId, a.id));
    if (n > 0) throw new GagalKeputusan("Kegiatan yang sudah punya pendaftar tidak bisa dihapus. Simpan sebagai draf untuk menyembunyikannya.");
    await tx.delete(kegiatan).where(eq(kegiatan.id, a.id));
    await catatAudit(a.adminId, AKSI_AUDIT.kegiatanHapus, `kegiatan:${a.id}`, { judul: lama.judul }, tx);
    return { berkasLama: lama.gambarPath };
  });
  await hapusBerkasPublik(berkasLama);
}

// ---------------------------------------------------------------------------------------------------------------
// Berita
// ---------------------------------------------------------------------------------------------------------------

/**
 * Waktu terbit: draf menyimpan jadwal yang dipilih (bila ada); terbit memakai jadwal, atau mempertahankan waktu
 * terbit lama bila sudah tayang, atau sekarang.
 */
export function waktuTerbitBerita(
  data: Pick<DataBerita, "status" | "jadwal">,
  lama: { status: string; terbitPada: Date | null } | null,
  sekarang: Date,
): Date | null {
  if (data.status === "draf") return data.jadwal;
  if (data.jadwal) return data.jadwal;
  if (lama?.status === "terbit" && lama.terbitPada && lama.terbitPada.getTime() <= sekarang.getTime()) return lama.terbitPada;
  return sekarang;
}

export async function simpanBerita(
  db: Db,
  a: { id: number | null; admin: { id: number; nama: string }; data: DataBerita; sampul: UbahBerkas; sekarang?: Date },
): Promise<{ id: number; slug: string }> {
  const sekarang = a.sekarang ?? new Date();
  return denganBerkas("berita", a.sampul, (sampulBaru) =>
    jalankanTransaksi(db, async (tx) => {
      const nilai = {
        judul: a.data.judul,
        kategori: a.data.kategori,
        isi: a.data.isi,
        ringkasan: ringkasanDariIsi(a.data.isi) || a.data.judul,
        status: a.data.status,
        ...(sampulBaru !== undefined ? { gambarPath: sampulBaru } : {}),
      };
      if (a.id === null) {
        const slug = await slugUnik(tx, berita, buatSlug(a.data.judul, "berita"), null);
        const [r] = await tx
          .insert(berita)
          .values({ ...nilai, slug, penulis: a.admin.nama, terbitPada: waktuTerbitBerita(a.data, null, sekarang) })
          .$returningId();
        if (!r) throw new Error("Gagal menyimpan berita.");
        await catatAudit(a.admin.id, aksiSimpan("berita", true, null, a.data.status), `berita:${r.id}`, { judul: a.data.judul, status: a.data.status }, tx);
        return { id: r.id, slug, berkasLama: null };
      }
      const [lama] = await tx
        .select({ judul: berita.judul, slug: berita.slug, status: berita.status, terbitPada: berita.terbitPada, gambarPath: berita.gambarPath })
        .from(berita)
        .where(eq(berita.id, a.id))
        .limit(1)
        .for("update");
      if (!lama) throw new GagalKeputusan("Berita tidak ditemukan. Mungkin sudah dihapus.");
      const slug = lama.status === "draf" && lama.judul !== a.data.judul ? await slugUnik(tx, berita, buatSlug(a.data.judul, "berita"), a.id) : lama.slug;
      await tx
        .update(berita)
        .set({ ...nilai, slug, terbitPada: waktuTerbitBerita(a.data, lama, sekarang) })
        .where(eq(berita.id, a.id));
      await catatAudit(a.admin.id, aksiSimpan("berita", false, lama.status, a.data.status), `berita:${a.id}`, { judul: a.data.judul, status: a.data.status }, tx);
      return { id: a.id, slug, berkasLama: sampulBaru !== undefined ? lama.gambarPath : null };
    }),
  );
}

export async function hapusBerita(db: Db, a: { id: number; adminId: number }): Promise<void> {
  const { berkasLama } = await jalankanTransaksi(db, async (tx) => {
    const [lama] = await tx.select({ judul: berita.judul, gambarPath: berita.gambarPath }).from(berita).where(eq(berita.id, a.id)).limit(1).for("update");
    if (!lama) throw new GagalKeputusan("Berita tidak ditemukan. Mungkin sudah dihapus.");
    await tx.delete(berita).where(eq(berita.id, a.id));
    await catatAudit(a.adminId, AKSI_AUDIT.beritaHapus, `berita:${a.id}`, { judul: lama.judul }, tx);
    return { berkasLama: lama.gambarPath };
  });
  await hapusBerkasPublik(berkasLama);
}

// ---------------------------------------------------------------------------------------------------------------
// Publikasi
// ---------------------------------------------------------------------------------------------------------------

export async function simpanPublikasi(
  db: Db,
  a: { id: number | null; adminId: number; data: DataPublikasi; pdf: UbahBerkas },
): Promise<{ id: number }> {
  return denganBerkas("publikasi", a.pdf, (pdfBaru) =>
    jalankanTransaksi(db, async (tx) => {
      const nilai = {
        jenis: a.data.jenis,
        judul: a.data.judul,
        penulis: a.data.penulis,
        tahun: a.data.tahun,
        tautan: a.data.doi,
        status: a.data.status,
        ...(pdfBaru !== undefined ? { berkasPath: pdfBaru } : {}),
      };
      const detail = { judul: a.data.judul, status: a.data.status };
      if (a.id === null) {
        const [r] = await tx.insert(publikasi).values(nilai).$returningId();
        if (!r) throw new Error("Gagal menyimpan publikasi.");
        await catatAudit(a.adminId, aksiSimpan("publikasi", true, null, a.data.status), `publikasi:${r.id}`, detail, tx);
        return { id: r.id, berkasLama: null };
      }
      const [lama] = await tx
        .select({ status: publikasi.status, berkasPath: publikasi.berkasPath })
        .from(publikasi)
        .where(eq(publikasi.id, a.id))
        .limit(1)
        .for("update");
      if (!lama) throw new GagalKeputusan("Publikasi tidak ditemukan. Mungkin sudah dihapus.");
      await tx.update(publikasi).set(nilai).where(eq(publikasi.id, a.id));
      await catatAudit(a.adminId, aksiSimpan("publikasi", false, lama.status, a.data.status), `publikasi:${a.id}`, detail, tx);
      return { id: a.id, berkasLama: pdfBaru !== undefined ? lama.berkasPath : null };
    }),
  );
}

export async function hapusPublikasi(db: Db, a: { id: number; adminId: number }): Promise<void> {
  const { berkasLama } = await jalankanTransaksi(db, async (tx) => {
    const [lama] = await tx
      .select({ judul: publikasi.judul, berkasPath: publikasi.berkasPath })
      .from(publikasi)
      .where(eq(publikasi.id, a.id))
      .limit(1)
      .for("update");
    if (!lama) throw new GagalKeputusan("Publikasi tidak ditemukan. Mungkin sudah dihapus.");
    await tx.delete(publikasi).where(eq(publikasi.id, a.id));
    await catatAudit(a.adminId, AKSI_AUDIT.publikasiHapus, `publikasi:${a.id}`, { judul: lama.judul }, tx);
    return { berkasLama: lama.berkasPath };
  });
  await hapusBerkasPublik(berkasLama);
}

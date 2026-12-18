// Pengingat masa berlaku otomatis (M3 kiri), dipanggil dari POST /api/cron/pengingat oleh cron hosting.
// Idempoten dua lapis: (1) pilihPenerimaPengingat melewati jenis yang sudah tercatat di pengingat_terkirim untuk masa
// berlaku yang sama; (2) baris pengingat_terkirim DIKLAIM (INSERT, unik per anggota + jenis + berlaku_sampai) SEBELUM
// email dikirim, sehingga dua panggilan bersamaan tidak bisa mengirim ganda. Bila email gagal, klaim dihapus supaya
// dicoba lagi pada panggilan berikutnya. Perpanjangan membuat berlaku_sampai baru, jadi pengingat periode berikutnya
// tetap terkirim.
import "server-only";
import { and, count, eq, gte, inArray, isNotNull, lte } from "drizzle-orm";
import type { Db } from "@/db";
import { anggota, pembayaran, pengingatTerkirim } from "@/db/schema";
import { emailPengingat } from "@/emails/keanggotaan";
import { AKSI_AUDIT, catatAudit } from "@/lib/audit";
import { tambahHari, tanggalJakarta } from "@/lib/domain/tanggal";
import { STATUS_ANGGOTA, statusAnggota, type StatusAnggota } from "@/lib/domain/keanggotaan";
import { kirimEmail } from "@/lib/email";
import { getSiteUrl } from "@/lib/env";
import { bacaAturanKeanggotaan } from "@/lib/pengaturan-db";
import { hariPengingat, pilihPenerimaPengingat, type CalonPengingat, type PengingatTerpilih } from "./aturan";

/** Batas email per panggilan; sisanya terkirim pada panggilan berikutnya (cron harian cukup). */
export const BATAS_PER_PANGGILAN = 200;

function galatDuplikat(e: unknown): boolean {
  for (let g: unknown = e, i = 0; g && typeof g === "object" && i < 5; i++) {
    if ((g as { errno?: unknown }).errno === 1062) return true;
    g = (g as { cause?: unknown }).cause;
  }
  return false;
}

/** Anggota disetujui yang masa berlakunya berakhir antara hari ini dan ambang terjauh, beserta catatan pengingatnya. */
export async function calonPengingat(db: Db, sekarang: Date, ambangHari: number): Promise<CalonPengingat[]> {
  const hariIni = tanggalJakarta(sekarang);
  const terjauh = tambahHari(hariIni, Math.max(...hariPengingat(ambangHari)));
  const baris = await db
    .select({ anggotaId: anggota.id, email: anggota.email, nomorAnggota: anggota.nomorAnggota, berlakuSampai: anggota.berlakuSampai })
    .from(anggota)
    .where(
      and(
        eq(anggota.statusPendaftaran, "disetujui"),
        isNotNull(anggota.nomorAnggota),
        gte(anggota.berlakuSampai, hariIni),
        lte(anggota.berlakuSampai, terjauh),
      ),
    );
  const calon = baris.filter((b): b is typeof b & { nomorAnggota: string; berlakuSampai: string } => b.nomorAnggota !== null && b.berlakuSampai !== null);
  if (calon.length === 0) return [];
  const ids = calon.map((c) => c.anggotaId);
  const [terkirim, menunggu] = await Promise.all([
    db
      .select({ anggotaId: pengingatTerkirim.anggotaId, jenis: pengingatTerkirim.jenis, berlakuSampai: pengingatTerkirim.berlakuSampai })
      .from(pengingatTerkirim)
      .where(inArray(pengingatTerkirim.anggotaId, ids)),
    db
      .select({ anggotaId: pembayaran.anggotaId })
      .from(pembayaran)
      .where(and(inArray(pembayaran.anggotaId, ids), eq(pembayaran.jenis, "perpanjang"), eq(pembayaran.status, "menunggu"))),
  ]);
  const adaMenunggu = new Set(menunggu.map((m) => m.anggotaId));
  return calon.map((c) => ({
    ...c,
    perpanjanganMenunggu: adaMenunggu.has(c.anggotaId),
    sudahTerkirim: terkirim.filter((t) => t.anggotaId === c.anggotaId && t.berlakuSampai === c.berlakuSampai).map((t) => t.jenis),
  }));
}

/** Jumlah anggota disetujui per status saat ini (dihitung dari tanggal; tidak ada kolom status yang perlu disinkronkan). */
export async function ringkasanStatus(db: Db, sekarang: Date, ambangHari: number): Promise<Record<StatusAnggota, number>> {
  const baris = await db
    .select({ berlakuSampai: anggota.berlakuSampai, jumlah: count() })
    .from(anggota)
    .where(and(eq(anggota.statusPendaftaran, "disetujui"), isNotNull(anggota.berlakuSampai)))
    .groupBy(anggota.berlakuSampai);
  const hasil = Object.fromEntries(STATUS_ANGGOTA.map((s) => [s, 0])) as Record<StatusAnggota, number>;
  for (const b of baris) if (b.berlakuSampai) hasil[statusAnggota(b.berlakuSampai, sekarang, ambangHari)] += b.jumlah;
  return hasil;
}

export type HasilPengingat = {
  /** Penerima yang jatuh tempo sebelum klaim. */
  jatuhTempo: number;
  dikirim: number;
  /** Sudah diklaim panggilan lain (bersamaan). */
  dilewati: number;
  gagal: number;
  /** Masih tersisa untuk panggilan berikutnya karena BATAS_PER_PANGGILAN. */
  tersisa: number;
  status: Record<StatusAnggota, number>;
};

export type PengirimPengingat = (p: PengingatTerpilih, isi: { subjek: string; teks: string; html: string }) => Promise<void>;

const kirimBawaan: PengirimPengingat = (p, isi) => kirimEmail({ ke: p.email, ...isi });

/**
 * Satu putaran pengingat. `kirim` bisa diganti di tes. Mencatat satu baris audit (pelaku Sistem) bila ada email yang
 * dikirim atau gagal.
 */
export async function jalankanPengingat(
  db: Db,
  o: { sekarang?: Date; kirim?: PengirimPengingat; batas?: number } = {},
): Promise<HasilPengingat> {
  const sekarang = o.sekarang ?? new Date();
  const kirim = o.kirim ?? kirimBawaan;
  const batas = o.batas ?? BATAS_PER_PANGGILAN;
  const aturan = await bacaAturanKeanggotaan(db);
  const terpilih = pilihPenerimaPengingat(await calonPengingat(db, sekarang, aturan.ambangSegeraBerakhirHari), sekarang, aturan.ambangSegeraBerakhirHari);
  const tautanPerpanjang = `${getSiteUrl()}/akun/perpanjang`;

  let dikirim = 0;
  let dilewati = 0;
  let gagal = 0;
  for (const p of terpilih.slice(0, batas)) {
    try {
      await db.insert(pengingatTerkirim).values({ anggotaId: p.anggotaId, jenis: p.jenis, berlakuSampai: p.berlakuSampai, dikirimPada: sekarang });
    } catch (e) {
      if (galatDuplikat(e)) {
        dilewati++;
        continue;
      }
      throw e;
    }
    const isi = emailPengingat({
      nomorAnggota: p.nomorAnggota,
      berlakuSampai: p.berlakuSampai,
      sisaHari: p.sisaHari,
      biaya: aturan.biaya,
      lamaBerlakuBulan: aturan.lamaBerlakuBulan,
      tautanPerpanjang,
    });
    try {
      await kirim(p, isi);
      dikirim++;
    } catch (e) {
      gagal++;
      console.error(`[pengingat] gagal mengirim ke anggota ${p.anggotaId}:`, e instanceof Error ? e.message : e);
      await db
        .delete(pengingatTerkirim)
        .where(and(eq(pengingatTerkirim.anggotaId, p.anggotaId), eq(pengingatTerkirim.jenis, p.jenis), eq(pengingatTerkirim.berlakuSampai, p.berlakuSampai)));
    }
  }

  if (dikirim > 0 || gagal > 0) {
    await catatAudit(null, AKSI_AUDIT.pengingatKirim, "cron:pengingat", { dikirim, gagal, dilewati, hari: hariPengingat(aturan.ambangSegeraBerakhirHari) }, db);
  }
  return {
    jatuhTempo: terpilih.length,
    dikirim,
    dilewati,
    gagal,
    tersisa: Math.max(0, terpilih.length - batas),
    status: await ringkasanStatus(db, sekarang, aturan.ambangSegeraBerakhirHari),
  };
}

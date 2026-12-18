// Pembatas laju jendela geser di database (tabel batas_laju), bersama untuk semua instance server. Sebelumnya di
// memori proses; di hosting serverless setiap instance punya memori sendiri, sehingga batasnya tidak berlaku.
//
// - Satu baris per percobaan yang diizinkan; percobaan ditolak bila sudah ada `batas` baris dalam jendela.
// - Hitung lalu sisip tidak atomik: dua permintaan yang benar-benar bersamaan bisa sama-sama lolos (melebihi batas
//   satu atau dua). Cukup untuk pembatas laju; penguncian akun admin tetap atomik di tabel percobaan_masuk.
// - Pembersihan baris kedaluwarsa berjalan di jalur yang sama (sebagian kecil panggilan menghapus maksimal 500 baris),
//   tanpa job terpisah.
// - Bila database gagal, percobaan DIIZINKAN (gagal-terbuka) dan galat dicatat: jalur yang dilindungi tetap butuh
//   database untuk bekerja, jadi menolak di sini hanya menambah gangguan.
import "server-only";
import { createHash } from "node:crypto";
import { and, count, eq, gt, sql } from "drizzle-orm";
import { getDb, type Db } from "@/db";
import { batasLaju } from "@/db/schema";

export type OpsiCoba = { nama: string; batas: number; jendelaMs: number; kunci: string; sekarang?: Date; peluangBersih?: number };

/** Peluang satu panggilan ikut membersihkan baris kedaluwarsa. */
const PELUANG_BERSIH = 0.05;

function hashKunci(nama: string, kunci: string): string {
  return createHash("sha256").update(`${nama}:${kunci}`).digest("hex");
}

/** Hapus baris yang sudah kedaluwarsa (maksimal `maks` per panggilan). Mengembalikan jumlah baris terhapus. */
export async function bersihkanBatasLaju(db: Db, sekarang: Date = new Date(), maks = 500): Promise<number> {
  const [r] = await db.execute(sql`delete from ${batasLaju} where ${batasLaju.kedaluwarsa} < ${sekarang} limit ${sql.raw(String(Math.max(1, Math.floor(maks))))}`);
  return (r as { affectedRows?: number }).affectedRows ?? 0;
}

/** Catat satu percobaan. True bila masih di bawah batas dalam jendela (diizinkan dan dicatat), false bila ditolak. */
export async function cobaBatasLaju(db: Db, o: OpsiCoba): Promise<boolean> {
  const sekarang = o.sekarang ?? new Date();
  const kunci = hashKunci(o.nama, o.kunci);
  const awal = new Date(sekarang.getTime() - o.jendelaMs);
  const [r] = await db
    .select({ n: count() })
    .from(batasLaju)
    .where(and(eq(batasLaju.kunci, kunci), gt(batasLaju.waktu, awal)));
  const izinkan = (r?.n ?? 0) < o.batas;
  if (izinkan) {
    await db.insert(batasLaju).values({ kunci, waktu: sekarang, kedaluwarsa: new Date(sekarang.getTime() + o.jendelaMs) });
  }
  if (Math.random() < (o.peluangBersih ?? PELUANG_BERSIH)) await bersihkanBatasLaju(db, sekarang);
  return izinkan;
}

/** Jumlah baris aktif untuk satu kunci (untuk tes dan pemeriksaan). */
export async function jumlahBatasLaju(db: Db, nama: string, kunci: string, sekarang: Date = new Date()): Promise<number> {
  const [r] = await db
    .select({ n: count() })
    .from(batasLaju)
    .where(and(eq(batasLaju.kunci, hashKunci(nama, kunci)), gt(batasLaju.kedaluwarsa, sekarang)));
  return r?.n ?? 0;
}

/**
 * Pembatas bernama, API sama dengan versi memori lama kecuali `coba` kini async:
 * `if (!(await pembatas("daftar", 5, 3_600_000).coba(ip))) ...`
 */
export function pembatas(nama: string, batas: number, jendelaMs: number): { coba(kunci: string): Promise<boolean> } {
  return {
    async coba(kunci: string): Promise<boolean> {
      try {
        return await cobaBatasLaju(getDb(), { nama, batas, jendelaMs, kunci });
      } catch (e) {
        console.error(`[batas-laju] ${nama} gagal diperiksa, percobaan diizinkan:`, e instanceof Error ? e.message : e);
        return true;
      }
    },
  };
}


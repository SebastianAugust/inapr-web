// Masuk anggota tanpa kata sandi (H1): satu tantangan = satu baris kode_masuk berisi hash kode 6 digit dan hash token
// tautan. Kode dan tautan berbagi status (dipakai, kedaluwarsa, percobaan). Email yang tidak terdaftar atau belum
// disetujui tetap mendapat baris tantangan (anggota_id kosong, kode acak yang tidak pernah dikirim) sehingga jalur,
// jawaban, dan hitungan sisa percobaan sama persis dengan email terdaftar.
import "server-only";
import { and, eq, gt, lt, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { anggota, kodeMasuk } from "@/db/schema";
import { jalankanTransaksi } from "@/db/transaksi";
import { getRahasiaSesi } from "@/lib/env";
import { KODE_BERLAKU_MENIT, KODE_MAKS_SALAH, nilaiKode, tautanBerlaku, type HasilKode, type KeadaanKode } from "./aturan";
import { buatKode, buatToken, hashKode, hashToken, samaHex } from "./token";

type HasilUpdate = [{ affectedRows: number }, unknown];

function barisBerubah(hasil: unknown): number {
  return (hasil as HasilUpdate)[0]?.affectedRows ?? 0;
}

export type Tantangan = {
  id: number;
  /** Terisi hanya bila email milik anggota yang disetujui: isi email yang harus dikirim. */
  kirim: { email: string; nama: string; kode: string; token: string } | null;
};

/** Buat tantangan baru untuk email (sudah dinormalkan). Tantangan lama milik anggota yang sama dibatalkan. */
export async function buatTantangan(email: string, sekarang = new Date()): Promise<Tantangan> {
  const db = getDb();
  const [a] = await db
    .select({ id: anggota.id, nama: anggota.nama, email: anggota.email })
    .from(anggota)
    .where(and(eq(anggota.email, email), eq(anggota.statusPendaftaran, "disetujui")))
    .limit(1);
  const token = buatToken();
  const hashT = hashToken(token);
  const kode = buatKode();
  const kedaluwarsa = new Date(sekarang.getTime() + KODE_BERLAKU_MENIT * 60_000);

  const id = await jalankanTransaksi(db, async (tx) => {
    if (a) {
      await tx.update(kodeMasuk).set({ dipakai: true }).where(and(eq(kodeMasuk.anggotaId, a.id), eq(kodeMasuk.dipakai, false)));
    }
    const [baru] = await tx
      .insert(kodeMasuk)
      .values({ anggotaId: a?.id ?? null, hashKode: hashKode(kode, hashT, getRahasiaSesi()), hashToken: hashT, kedaluwarsa })
      .$returningId();
    return baru.id;
  });

  // Bersihkan tantangan lama (lebih dari sehari lewat kedaluwarsa); murah karena ada indeks kedaluwarsa.
  await db.delete(kodeMasuk).where(lt(kodeMasuk.kedaluwarsa, new Date(sekarang.getTime() - 86_400_000)));

  return { id, kirim: a ? { email: a.email, nama: a.nama, kode, token } : null };
}

async function bacaTantangan(where: ReturnType<typeof eq>) {
  const [t] = await getDb()
    .select({
      id: kodeMasuk.id,
      anggotaId: kodeMasuk.anggotaId,
      hashKode: kodeMasuk.hashKode,
      hashToken: kodeMasuk.hashToken,
      kedaluwarsa: kodeMasuk.kedaluwarsa,
      dipakai: kodeMasuk.dipakai,
      percobaan: kodeMasuk.percobaan,
    })
    .from(kodeMasuk)
    .where(where)
    .limit(1);
  return t ?? null;
}

function keadaan(t: NonNullable<Awaited<ReturnType<typeof bacaTantangan>>>): KeadaanKode {
  return { dipakai: t.dipakai, kedaluwarsa: t.kedaluwarsa, percobaan: t.percobaan, untukAnggota: t.anggotaId !== null };
}

/**
 * Tandai tantangan terpakai secara atomik (hanya satu permintaan yang bisa menang), lalu pastikan anggotanya masih
 * disetujui. Mengembalikan id anggota, atau null.
 */
async function pakai(id: number, anggotaId: number, sekarang: Date): Promise<number | null> {
  const db = getDb();
  const hasil = await db
    .update(kodeMasuk)
    .set({ dipakai: true })
    .where(and(eq(kodeMasuk.id, id), eq(kodeMasuk.dipakai, false), lt(kodeMasuk.percobaan, KODE_MAKS_SALAH), gt(kodeMasuk.kedaluwarsa, sekarang)));
  if (barisBerubah(hasil) !== 1) return null;
  const [a] = await db
    .select({ id: anggota.id })
    .from(anggota)
    .where(and(eq(anggota.id, anggotaId), eq(anggota.statusPendaftaran, "disetujui")))
    .limit(1);
  return a?.id ?? null;
}

export type HasilPeriksa = { hasil: "berhasil"; anggotaId: number } | Exclude<HasilKode, { hasil: "berhasil" }>;

/** Periksa satu tebakan kode untuk tantangan `id`. Tebakan salah dicatat atomik (percobaan + 1). */
export async function periksaKode(id: number, kode: string, sekarang = new Date()): Promise<HasilPeriksa> {
  const t = await bacaTantangan(eq(kodeMasuk.id, id));
  const cocok = t ? samaHex(hashKode(kode, t.hashToken, getRahasiaSesi()), t.hashKode) : false;
  const h = nilaiKode(t ? keadaan(t) : null, cocok, sekarang);

  if (h.hasil === "berhasil" && t?.anggotaId) {
    const anggotaId = await pakai(t.id, t.anggotaId, sekarang);
    return anggotaId ? { hasil: "berhasil", anggotaId } : { hasil: "tidak_berlaku" };
  }
  if (h.hasil === "salah" && t) {
    const db = getDb();
    await db
      .update(kodeMasuk)
      .set({ percobaan: sql`${kodeMasuk.percobaan} + 1` })
      .where(and(eq(kodeMasuk.id, t.id), eq(kodeMasuk.dipakai, false), lt(kodeMasuk.percobaan, KODE_MAKS_SALAH)));
    const sesudah = await bacaTantangan(eq(kodeMasuk.id, t.id));
    return { hasil: "salah", sisa: Math.max(0, KODE_MAKS_SALAH - (sesudah?.percobaan ?? KODE_MAKS_SALAH)) };
  }
  return h.hasil === "berhasil" ? { hasil: "tidak_berlaku" } : h;
}

/** Pakai tautan masuk dari email. Mengembalikan id anggota bila berhasil, atau null bila tidak berlaku. */
export async function pakaiTautan(token: string, sekarang = new Date()): Promise<number | null> {
  const t = await bacaTantangan(eq(kodeMasuk.hashToken, hashToken(token)));
  if (!t || !t.anggotaId || !tautanBerlaku(keadaan(t), sekarang)) return null;
  return pakai(t.id, t.anggotaId, sekarang);
}

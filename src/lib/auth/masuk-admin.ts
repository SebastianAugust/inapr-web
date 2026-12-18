// Masuk admin (A1) dan atur ulang kata sandi (A5).
// - Kegagalan dihitung per email (kunci = HMAC email) di tabel percobaan_masuk, juga untuk email yang tidak terdaftar,
//   sehingga pesan "dikunci" tidak membocorkan email mana yang terdaftar. Hitungan kedaluwarsa setelah 15 menit tenang.
// - Email yang tidak ada tetap menjalankan bcrypt terhadap hash tiruan supaya waktu jawab tidak membedakan.
// - Token atur ulang: acak 256 bit, hanya hash yang disimpan, berlaku 30 menit, sekali pakai.
import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import { and, eq, gt, sql } from "drizzle-orm";
import { getDb } from "@/db";
import { penggunaAdmin, percobaanMasuk, resetSandi } from "@/db/schema";
import { jalankanTransaksi } from "@/db/transaksi";
import { AKSI_AUDIT, catatAudit } from "@/lib/audit";
import { getRahasiaSesi } from "@/lib/env";
import { cocokkanSandi, hashSandi } from "@/lib/sandi";
import { ADMIN_KUNCI_MENIT, ADMIN_MAKS_GAGAL, RESET_BERLAKU_MENIT, sisaMenitKunci, type PeranAdmin } from "./aturan";
import { cabutSemuaSesi } from "./sesi";
import { buatToken, hashToken } from "./token";

function kunciEmail(email: string): string {
  return createHmac("sha256", getRahasiaSesi()).update(`admin-masuk:${email}`).digest("hex");
}

let hashTiruan: Promise<string> | undefined;
/** Hash bcrypt acak untuk email yang tidak ada (dibuat sekali per proses). */
function ambilHashTiruan(): Promise<string> {
  hashTiruan ??= hashSandi(randomBytes(24).toString("base64url"));
  return hashTiruan;
}

export type HasilMasukAdmin =
  | { status: "berhasil"; admin: { id: number; nama: string; email: string; peran: PeranAdmin } }
  | { status: "salah"; gagal: number; akunId: number | null; baruDikunci: boolean }
  | { status: "terkunci"; menit: number };

export async function cobaMasukAdmin(email: string, sandi: string, sekarang = new Date()): Promise<HasilMasukAdmin> {
  const db = getDb();
  const kunci = kunciEmail(email);
  const [catatan] = await db.select().from(percobaanMasuk).where(eq(percobaanMasuk.kunci, kunci)).limit(1);
  const menit = sisaMenitKunci(catatan?.terkunciSampai ?? null, sekarang);
  if (menit > 0) return { status: "terkunci", menit };

  const [akun] = await db
    .select({ id: penggunaAdmin.id, nama: penggunaAdmin.nama, email: penggunaAdmin.email, peran: penggunaAdmin.peran, hashSandi: penggunaAdmin.hashSandi, aktif: penggunaAdmin.aktif })
    .from(penggunaAdmin)
    .where(eq(penggunaAdmin.email, email))
    .limit(1);
  const cocok = await cocokkanSandi(sandi, akun?.aktif ? akun.hashSandi : await ambilHashTiruan());

  if (cocok && akun?.aktif) {
    await db.delete(percobaanMasuk).where(eq(percobaanMasuk.kunci, kunci));
    await db.update(penggunaAdmin).set({ terakhirMasuk: sekarang }).where(eq(penggunaAdmin.id, akun.id));
    return { status: "berhasil", admin: { id: akun.id, nama: akun.nama, email: akun.email, peran: akun.peran } };
  }

  // Hitungan lama (tenang lebih dari jendela kunci) dimulai dari nol.
  const basi = catatan && catatan.diperbaruiPada.getTime() < sekarang.getTime() - ADMIN_KUNCI_MENIT * 60_000;
  await db
    .insert(percobaanMasuk)
    .values({ kunci, gagal: 1, terkunciSampai: null, diperbaruiPada: sekarang })
    .onDuplicateKeyUpdate({ set: { gagal: basi ? 1 : sql`${percobaanMasuk.gagal} + 1`, terkunciSampai: null, diperbaruiPada: sekarang } });
  const [sesudah] = await db.select({ gagal: percobaanMasuk.gagal }).from(percobaanMasuk).where(eq(percobaanMasuk.kunci, kunci)).limit(1);
  const gagal = sesudah?.gagal ?? 1;
  const baruDikunci = gagal >= ADMIN_MAKS_GAGAL;
  if (baruDikunci) {
    await db
      .update(percobaanMasuk)
      .set({ gagal: 0, terkunciSampai: new Date(sekarang.getTime() + ADMIN_KUNCI_MENIT * 60_000) })
      .where(eq(percobaanMasuk.kunci, kunci));
  }
  return { status: "salah", gagal, akunId: akun?.id ?? null, baruDikunci };
}

/** Buat token atur ulang untuk akun aktif dengan email ini. Null bila tidak ada (pemanggil tetap menjawab seragam). */
export async function buatTokenReset(email: string, sekarang = new Date()): Promise<{ id: number; nama: string; email: string; token: string } | null> {
  const db = getDb();
  const [akun] = await db
    .select({ id: penggunaAdmin.id, nama: penggunaAdmin.nama, email: penggunaAdmin.email })
    .from(penggunaAdmin)
    .where(and(eq(penggunaAdmin.email, email), eq(penggunaAdmin.aktif, true)))
    .limit(1);
  if (!akun) return null;
  const token = buatToken();
  await jalankanTransaksi(db, async (tx) => {
    await tx.update(resetSandi).set({ dipakai: true }).where(and(eq(resetSandi.penggunaAdminId, akun.id), eq(resetSandi.dipakai, false)));
    await tx.insert(resetSandi).values({
      penggunaAdminId: akun.id,
      hashToken: hashToken(token),
      kedaluwarsa: new Date(sekarang.getTime() + RESET_BERLAKU_MENIT * 60_000),
    });
  });
  return { ...akun, token };
}

/** Apakah token atur ulang masih bisa dipakai (untuk menampilkan formulir kata sandi baru). */
export async function tokenResetBerlaku(token: string, sekarang = new Date()): Promise<boolean> {
  const [baris] = await getDb()
    .select({ id: resetSandi.id })
    .from(resetSandi)
    .innerJoin(penggunaAdmin, eq(penggunaAdmin.id, resetSandi.penggunaAdminId))
    .where(and(eq(resetSandi.hashToken, hashToken(token)), eq(resetSandi.dipakai, false), gt(resetSandi.kedaluwarsa, sekarang), eq(penggunaAdmin.aktif, true)))
    .limit(1);
  return Boolean(baris);
}

/**
 * Ganti kata sandi memakai token. Dalam satu transaksi: token dikunci baris dan ditandai terpakai (juga token lain
 * milik akun itu), hash diganti, semua sesi admin akun itu dicabut, hitungan gagal dihapus, dan audit dicatat.
 * Mengembalikan id akun, atau null bila token tidak berlaku.
 */
export async function gantiSandiDenganToken(token: string, sandiBaru: string, sekarang = new Date()): Promise<number | null> {
  const hashBaru = await hashSandi(sandiBaru);
  return jalankanTransaksi(getDb(), async (tx) => {
    const [baris] = await tx
      .select({ id: resetSandi.id, akunId: penggunaAdmin.id, email: penggunaAdmin.email })
      .from(resetSandi)
      .innerJoin(penggunaAdmin, eq(penggunaAdmin.id, resetSandi.penggunaAdminId))
      .where(and(eq(resetSandi.hashToken, hashToken(token)), eq(resetSandi.dipakai, false), gt(resetSandi.kedaluwarsa, sekarang), eq(penggunaAdmin.aktif, true)))
      .limit(1)
      .for("update");
    if (!baris) return null;
    await tx.update(resetSandi).set({ dipakai: true }).where(eq(resetSandi.penggunaAdminId, baris.akunId));
    await tx.update(penggunaAdmin).set({ hashSandi: hashBaru }).where(eq(penggunaAdmin.id, baris.akunId));
    await cabutSemuaSesi("admin", baris.akunId, tx);
    await tx.delete(percobaanMasuk).where(eq(percobaanMasuk.kunci, kunciEmail(baris.email)));
    await catatAudit(baris.akunId, AKSI_AUDIT.adminResetSandi, `pengguna_admin:${baris.akunId}`, null, tx);
    return baris.akunId;
  });
}

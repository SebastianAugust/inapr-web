// Kelola pengguna admin (B11, hanya superadmin): undang, kirim ulang undangan, ubah peran, nonaktifkan/aktifkan.
// Undangan memakai mekanisme tautan atur ulang kata sandi (tabel reset_sandi, token acak yang hanya disimpan hash-nya)
// dengan masa berlaku lebih panjang; tautannya membuka /admin/lupa-kata-sandi?token=... (formulir kata sandi baru).
// Akun undangan dibuat aktif dengan kata sandi acak yang tidak diketahui siapa pun sampai tautan dipakai.
import "server-only";
import { randomBytes } from "node:crypto";
import { and, asc, count, desc, eq, ne, sql } from "drizzle-orm";
import { connection } from "next/server";
import { getDb, type Db } from "@/db";
import { penggunaAdmin, resetSandi } from "@/db/schema";
import { jalankanTransaksi, type Transaksi } from "@/db/transaksi";
import { AKSI_AUDIT, catatAudit } from "@/lib/audit";
import type { PeranAdmin } from "@/lib/auth/aturan";
import { cabutSemuaSesi } from "@/lib/auth/sesi";
import { buatToken, hashToken } from "@/lib/auth/token";
import { hashSandi } from "@/lib/sandi";
import { GagalKeputusan } from "./keputusan";
import { periksaUbahPengguna, UNDANGAN_BERLAKU_JAM } from "./pengguna-aturan";

export type BarisPengguna = {
  id: number;
  nama: string;
  email: string;
  peran: PeranAdmin;
  aktif: boolean;
  terakhirMasuk: Date | null;
};

/** Semua pengguna admin: yang aktif dulu, superadmin dulu, lalu nama. */
export async function daftarPengguna(): Promise<BarisPengguna[]> {
  await connection();
  return getDb()
    .select({
      id: penggunaAdmin.id,
      nama: penggunaAdmin.nama,
      email: penggunaAdmin.email,
      peran: penggunaAdmin.peran,
      aktif: penggunaAdmin.aktif,
      terakhirMasuk: penggunaAdmin.terakhirMasuk,
    })
    .from(penggunaAdmin)
    .orderBy(desc(penggunaAdmin.aktif), asc(sql`${penggunaAdmin.peran} = 'admin'`), asc(penggunaAdmin.nama), asc(penggunaAdmin.id));
}

export class EmailPenggunaDipakai extends Error {}

async function buatUndangan(tx: Transaksi, penggunaId: number, sekarang: Date): Promise<string> {
  const token = buatToken();
  await tx.update(resetSandi).set({ dipakai: true }).where(and(eq(resetSandi.penggunaAdminId, penggunaId), eq(resetSandi.dipakai, false)));
  await tx.insert(resetSandi).values({
    penggunaAdminId: penggunaId,
    hashToken: hashToken(token),
    kedaluwarsa: new Date(sekarang.getTime() + UNDANGAN_BERLAKU_JAM * 3_600_000),
  });
  return token;
}

/** Undang pengurus baru. Mengembalikan token tautan (dikirim lewat email oleh pemanggil, tidak disimpan mentah). */
export async function undangPengguna(
  db: Db,
  a: { adminId: number; nama: string; email: string; peran: PeranAdmin; sekarang?: Date },
): Promise<{ id: number; token: string }> {
  const sekarang = a.sekarang ?? new Date();
  const hashAcak = await hashSandi(randomBytes(32).toString("base64url"));
  return jalankanTransaksi(db, async (tx) => {
    const [ada] = await tx.select({ id: penggunaAdmin.id }).from(penggunaAdmin).where(eq(penggunaAdmin.email, a.email)).limit(1);
    if (ada) throw new EmailPenggunaDipakai("Email ini sudah terdaftar sebagai pengurus.");
    const [r] = await tx.insert(penggunaAdmin).values({ nama: a.nama, email: a.email, peran: a.peran, hashSandi: hashAcak, aktif: true }).$returningId();
    if (!r) throw new Error("Gagal membuat akun pengurus.");
    const token = await buatUndangan(tx, r.id, sekarang);
    await catatAudit(a.adminId, AKSI_AUDIT.penggunaUndang, `pengguna_admin:${r.id}`, { peran: a.peran }, tx);
    return { id: r.id, token };
  });
}

/** Kirim ulang undangan untuk pengurus aktif yang belum pernah masuk. Tautan lama tidak berlaku lagi. */
export async function kirimUlangUndangan(
  db: Db,
  a: { adminId: number; id: number; sekarang?: Date },
): Promise<{ nama: string; email: string; peran: PeranAdmin; token: string }> {
  const sekarang = a.sekarang ?? new Date();
  return jalankanTransaksi(db, async (tx) => {
    const [p] = await tx
      .select({ nama: penggunaAdmin.nama, email: penggunaAdmin.email, peran: penggunaAdmin.peran, aktif: penggunaAdmin.aktif, terakhirMasuk: penggunaAdmin.terakhirMasuk })
      .from(penggunaAdmin)
      .where(eq(penggunaAdmin.id, a.id))
      .limit(1)
      .for("update");
    if (!p) throw new GagalKeputusan("Pengurus tidak ditemukan.");
    if (!p.aktif) throw new GagalKeputusan("Akun ini nonaktif. Aktifkan dulu sebelum mengirim undangan.");
    if (p.terakhirMasuk) throw new GagalKeputusan("Pengurus ini sudah pernah masuk; undangan tidak diperlukan.");
    const token = await buatUndangan(tx, a.id, sekarang);
    await catatAudit(a.adminId, AKSI_AUDIT.penggunaKirimUlang, `pengguna_admin:${a.id}`, null, tx);
    return { nama: p.nama, email: p.email, peran: p.peran, token };
  });
}

/**
 * Ubah peran dan/atau keaktifan. Semua superadmin aktif dikunci (FOR UPDATE) sebelum dihitung, sehingga dua
 * superadmin yang saling menurunkan bersamaan tidak bisa membuat sistem tanpa superadmin. Nonaktif = semua sesinya
 * dicabut saat itu juga.
 */
export async function ubahPengguna(
  db: Db,
  a: { adminId: number; id: number; peran: PeranAdmin; aktif: boolean },
): Promise<{ berubah: boolean }> {
  return jalankanTransaksi(db, async (tx) => {
    // Kunci baris superadmin aktif dan target dengan urutan id yang sama di setiap transaksi (menghindari deadlock).
    await tx
      .select({ id: penggunaAdmin.id })
      .from(penggunaAdmin)
      .where(sql`(${penggunaAdmin.peran} = 'superadmin' and ${penggunaAdmin.aktif} = true) or ${penggunaAdmin.id} = ${a.id}`)
      .orderBy(asc(penggunaAdmin.id))
      .for("update");
    const [target] = await tx
      .select({ id: penggunaAdmin.id, peran: penggunaAdmin.peran, aktif: penggunaAdmin.aktif })
      .from(penggunaAdmin)
      .where(eq(penggunaAdmin.id, a.id))
      .limit(1);
    if (!target) throw new GagalKeputusan("Pengurus tidak ditemukan.");
    const [{ n } = { n: 0 }] = await tx
      .select({ n: count() })
      .from(penggunaAdmin)
      .where(and(eq(penggunaAdmin.peran, "superadmin"), eq(penggunaAdmin.aktif, true), ne(penggunaAdmin.id, a.id)));
    const galat = periksaUbahPengguna({ pelakuId: a.adminId, target, baru: { peran: a.peran, aktif: a.aktif }, superadminAktifLain: n });
    if (galat) throw new GagalKeputusan(galat);
    if (target.peran === a.peran && target.aktif === a.aktif) return { berubah: false };

    await tx.update(penggunaAdmin).set({ peran: a.peran, aktif: a.aktif }).where(eq(penggunaAdmin.id, a.id));
    const objek = `pengguna_admin:${a.id}`;
    if (target.peran !== a.peran) {
      await catatAudit(a.adminId, AKSI_AUDIT.penggunaUbah, objek, { peranDari: target.peran, peranKe: a.peran }, tx);
    }
    if (target.aktif !== a.aktif) {
      await catatAudit(a.adminId, a.aktif ? AKSI_AUDIT.penggunaAktifkan : AKSI_AUDIT.penggunaNonaktif, objek, null, tx);
    }
    // Peran baru berlaku di permintaan berikutnya (sesi membaca peran dari DB); nonaktif mencabut sesi.
    if (!a.aktif) await cabutSemuaSesi("admin", a.id, tx);
    return { berubah: true };
  });
}

/** Detail satu pengguna untuk kartu "Ubah pengurus". */
export async function penggunaUntukDiubah(id: number): Promise<BarisPengguna | null> {
  await connection();
  const [p] = await getDb()
    .select({
      id: penggunaAdmin.id,
      nama: penggunaAdmin.nama,
      email: penggunaAdmin.email,
      peran: penggunaAdmin.peran,
      aktif: penggunaAdmin.aktif,
      terakhirMasuk: penggunaAdmin.terakhirMasuk,
    })
    .from(penggunaAdmin)
    .where(eq(penggunaAdmin.id, id))
    .limit(1);
  return p ?? null;
}

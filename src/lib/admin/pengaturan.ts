// Baca dan simpan pengaturan (B4, hanya superadmin). Nilai disimpan sebagai teks di tabel `pengaturan`; setiap kunci
// yang berubah dicatat satu baris audit dengan nilai lama dan baru. Pembacaan untuk perhitungan (biaya, lama
// berlaku, ambang) ada di src/lib/pengaturan-db.ts dan selalu membaca DB saat itu, sehingga perubahan di sini
// langsung dipakai alur persetujuan berikutnya.
import "server-only";
import { inArray } from "drizzle-orm";
import { connection } from "next/server";
import { getDb, type Db } from "@/db";
import { pengaturan } from "@/db/schema";
import { jalankanTransaksi } from "@/db/transaksi";
import { AKSI_AUDIT, catatAudit } from "@/lib/audit";
import { hapusBerkasPrivat, simpanBerkasPrivat } from "@/lib/berkas-privat";
import { PENGATURAN_AWAL, type KunciPengaturan } from "@/lib/pengaturan";

export type NilaiPengaturan = Record<KunciPengaturan, string>;

const SEMUA_KUNCI = Object.keys(PENGATURAN_AWAL) as KunciPengaturan[];

/** Semua pengaturan; kunci yang belum ada di DB memakai nilai awal. */
export async function bacaSemuaPengaturan(): Promise<NilaiPengaturan> {
  await connection();
  const baris = await getDb().select({ kunci: pengaturan.kunci, nilai: pengaturan.nilai }).from(pengaturan);
  const hasil = { ...PENGATURAN_AWAL } as NilaiPengaturan;
  for (const b of baris) if (Object.hasOwn(PENGATURAN_AWAL, b.kunci)) hasil[b.kunci as KunciPengaturan] = b.nilai;
  return hasil;
}

/**
 * Simpan sebagian pengaturan dalam satu transaksi (baris dikunci supaya dua superadmin tidak saling menimpa tanpa
 * jejak). Mengembalikan kunci yang benar-benar berubah.
 */
export async function simpanPengaturan(
  db: Db,
  a: { adminId: number; nilai: Partial<Record<KunciPengaturan, string | number>> },
): Promise<KunciPengaturan[]> {
  const masuk = Object.entries(a.nilai)
    .filter(([k]) => SEMUA_KUNCI.includes(k as KunciPengaturan))
    .map(([k, v]) => [k as KunciPengaturan, String(v)] as const);
  if (masuk.length === 0) return [];
  return jalankanTransaksi(db, async (tx) => {
    const lama = await tx
      .select({ kunci: pengaturan.kunci, nilai: pengaturan.nilai })
      .from(pengaturan)
      .where(
        inArray(
          pengaturan.kunci,
          masuk.map(([k]) => k),
        ),
      )
      .for("update");
    const peta = new Map(lama.map((b) => [b.kunci, b.nilai]));
    const berubah: KunciPengaturan[] = [];
    for (const [kunci, ke] of masuk) {
      const dari = peta.get(kunci) ?? PENGATURAN_AWAL[kunci];
      if (dari === ke && peta.has(kunci)) continue;
      await tx
        .insert(pengaturan)
        .values({ kunci, nilai: ke, diperbaruiOleh: a.adminId })
        .onDuplicateKeyUpdate({ set: { nilai: ke, diperbaruiOleh: a.adminId } });
      if (dari !== ke) {
        berubah.push(kunci);
        await catatAudit(a.adminId, AKSI_AUDIT.pengaturanUbah, `pengaturan:${kunci}`, { kunci, dari, ke }, tx);
      }
    }
    return berubah;
  });
}

/** Ganti tanda tangan penandatangan (PNG, berkas privat). Berkas lama dibuang setelah tersimpan. */
export async function simpanTandaTangan(db: Db, a: { adminId: number; isi: Uint8Array }): Promise<string> {
  const rel = await simpanBerkasPrivat(a.isi, "ttd", "png");
  let lama: string | undefined;
  try {
    lama = await jalankanTransaksi(db, async (tx) => {
      const [b] = await tx.select({ nilai: pengaturan.nilai }).from(pengaturan).where(inArray(pengaturan.kunci, ["penandatangan_ttd"])).for("update");
      await tx
        .insert(pengaturan)
        .values({ kunci: "penandatangan_ttd", nilai: rel, diperbaruiOleh: a.adminId })
        .onDuplicateKeyUpdate({ set: { nilai: rel, diperbaruiOleh: a.adminId } });
      await catatAudit(a.adminId, AKSI_AUDIT.pengaturanUbah, "pengaturan:penandatangan_ttd", { kunci: "penandatangan_ttd" }, tx);
      return b?.nilai;
    });
  } catch (e) {
    await hapusBerkasPrivat(rel);
    throw e;
  }
  await hapusBerkasPrivat(lama);
  return rel;
}

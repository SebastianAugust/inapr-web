// Ubah data anggota dan tambah anggota manual (B5). Masa berlaku TIDAK bisa diketik admin (DESIGN-SPEC bagian 3):
// anggota manual mendapat berlaku_sampai dari tanggal hari ini + lama_berlaku_bulan, sama seperti persetujuan.
import "server-only";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import { anggota, pembayaran } from "@/db/schema";
import { jalankanTransaksi } from "@/db/transaksi";
import { AKSI_AUDIT, catatAudit } from "@/lib/audit";
import { hitungBerlakuSampai } from "@/lib/domain/keanggotaan";
import { buatNomorAnggota } from "@/lib/domain/nomor-anggota";
import type { TanggalKalender } from "@/lib/domain/tanggal";
import { skemaDataDiri, skemaProfil } from "@/lib/pendaftaran/skema";
import { bacaAturanKeanggotaan } from "@/lib/pengaturan-db";
import { GagalKeputusan } from "./keputusan";

/** Data anggota yang boleh diubah admin; aturan field sama dengan formulir pendaftaran (N7, N1). */
export const skemaDataAnggota = skemaDataDiri.extend(skemaProfil.shape).extend({ tampilDiDirektori: z.boolean() });
export type DataAnggota = z.infer<typeof skemaDataAnggota>;

export class EmailSudahDipakai extends GagalKeputusan {
  constructor() {
    super("Email ini sudah dipakai anggota atau pendaftar lain.");
  }
}

const FIELD: Array<keyof DataAnggota> = ["nama", "email", "institusi", "telepon", "areaRiset", "profilSingkat", "tampilDiDirektori"];

function sama(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/** Simpan perubahan data anggota yang sudah disetujui. Mengembalikan nama field yang berubah (dicatat di audit). */
export async function ubahAnggota(db: Db, a: { id: number; adminId: number; data: DataAnggota }): Promise<{ berubah: string[] }> {
  return jalankanTransaksi(db, async (tx) => {
    const [lama] = await tx
      .select({
        nama: anggota.nama,
        email: anggota.email,
        institusi: anggota.institusi,
        telepon: anggota.telepon,
        areaRiset: anggota.areaRiset,
        profilSingkat: anggota.profilSingkat,
        tampilDiDirektori: anggota.tampilDiDirektori,
        status: anggota.statusPendaftaran,
      })
      .from(anggota)
      .where(eq(anggota.id, a.id))
      .for("update");
    if (!lama || lama.status !== "disetujui") throw new GagalKeputusan("Anggota tidak ditemukan.");

    const baru = { ...a.data, profilSingkat: a.data.profilSingkat || null };
    const berubah = FIELD.filter((f) => !sama(baru[f] ?? null, lama[f] ?? null));
    if (berubah.length === 0) return { berubah };

    if (berubah.includes("email")) {
      const [lain] = await tx.select({ id: anggota.id }).from(anggota).where(and(eq(anggota.email, baru.email), ne(anggota.id, a.id))).limit(1);
      if (lain) throw new EmailSudahDipakai();
    }
    await tx
      .update(anggota)
      .set(Object.fromEntries(berubah.map((f) => [f, baru[f]])))
      .where(eq(anggota.id, a.id));
    await catatAudit(a.adminId, AKSI_AUDIT.anggotaUbah, `anggota:${a.id}`, { field: berubah }, tx);
    return { berubah };
  });
}

/**
 * B5 "Tambah anggota manual" (mis. pembayaran diterima di luar formulir): anggota langsung disetujui dengan nomor
 * anggota hari ini, masa berlaku dari pengaturan, dan catatan pembayaran pendaftaran sebesar biaya saat ini.
 */
export async function tambahAnggotaManual(
  db: Db,
  a: { adminId: number; data: DataAnggota; sekarang?: Date },
): Promise<{ id: number; nama: string; email: string; nomorAnggota: string; berlakuSampai: TanggalKalender }> {
  const sekarang = a.sekarang ?? new Date();
  return jalankanTransaksi(db, async (tx) => {
    const [ada] = await tx.select({ id: anggota.id }).from(anggota).where(eq(anggota.email, a.data.email)).limit(1);
    if (ada) throw new EmailSudahDipakai();
    const aturan = await bacaAturanKeanggotaan(tx);
    const nomorAnggota = await buatNomorAnggota(tx, sekarang);
    const berlakuSampai = hitungBerlakuSampai(sekarang, aturan.lamaBerlakuBulan);
    const [baru] = await tx
      .insert(anggota)
      .values({
        ...a.data,
        profilSingkat: a.data.profilSingkat || null,
        statusPendaftaran: "disetujui",
        nomorAnggota,
        disetujuiPada: sekarang,
        disetujuiOleh: a.adminId,
        berlakuSampai,
        dibuatPada: sekarang,
      })
      .$returningId();
    await tx.insert(pembayaran).values({
      anggotaId: baru.id,
      jenis: "daftar",
      jumlah: aturan.biaya,
      status: "diterima",
      diperiksaOleh: a.adminId,
      diperiksaPada: sekarang,
      catatan: "Ditambahkan manual oleh admin.",
      dibuatPada: sekarang,
    });
    await catatAudit(a.adminId, AKSI_AUDIT.anggotaTambah, `anggota:${baru.id}`, { nomorAnggota, berlakuSampai }, tx);
    return { id: baru.id, nama: a.data.nama, email: a.data.email, nomorAnggota, berlakuSampai };
  });
}

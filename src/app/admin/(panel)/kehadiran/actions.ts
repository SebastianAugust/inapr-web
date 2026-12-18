"use server";

import { refresh } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { getDb } from "@/db";
import { PESAN_GANGGUAN, PESAN_TIDAK_SAH } from "@/lib/admin/form-server";
import { GagalKeputusan } from "@/lib/admin/keputusan";
import { wajibAdmin } from "@/lib/auth/penjaga";
import { kirimEmailSertifikat } from "@/lib/sertifikat/kirim";
import { tandaiKehadiran, terbitkanUntukYangHadir } from "@/lib/sertifikat/layanan";

export type HasilKehadiran = { status: "berhasil" | "galat"; pesan: string };

const id = z.number().int().positive().max(4_294_967_295);
const skemaTandai = z.object({ kegiatanId: id, pendaftarIds: z.array(id).min(1).max(2000), hadir: z.boolean() });

/** B3: tandai hadir / tidak hadir satu peserta (saklar) atau banyak sekaligus (pilihan massal). */
export async function tandaiAksi(masukan: { kegiatanId: number; pendaftarIds: number[]; hadir: boolean }): Promise<HasilKehadiran> {
  const admin = await wajibAdmin();
  const r = skemaTandai.safeParse(masukan);
  if (!r.success) return { status: "galat", pesan: PESAN_TIDAK_SAH };
  try {
    const { berubah } = await tandaiKehadiran(getDb(), { ...r.data, adminId: admin.id });
    refresh();
    const n = r.data.pendaftarIds.length;
    if (n === 1) return { status: "berhasil", pesan: r.data.hadir ? "Ditandai hadir." : "Tanda hadir dibatalkan." };
    return { status: "berhasil", pesan: `${berubah} dari ${n} peserta ditandai ${r.data.hadir ? "hadir" : "tidak hadir"}.` };
  } catch (e) {
    if (e instanceof GagalKeputusan) return { status: "galat", pesan: e.message };
    console.error("[admin] gagal menandai kehadiran:", e instanceof Error ? e.message : e);
    return { status: "galat", pesan: PESAN_GANGGUAN };
  }
}

/** B3 "Terbitkan untuk anggota yang hadir": terbitkan semua sertifikat yang menunggu, lalu kirim emailnya (M3). */
export async function terbitkanAksi(kegiatanId: number): Promise<HasilKehadiran> {
  const admin = await wajibAdmin();
  const r = id.safeParse(kegiatanId);
  if (!r.success) return { status: "galat", pesan: PESAN_TIDAK_SAH };
  try {
    const terbit = await terbitkanUntukYangHadir(getDb(), { kegiatanId: r.data, adminId: admin.id });
    refresh();
    if (terbit.length === 0) return { status: "berhasil", pesan: "Tidak ada sertifikat yang menunggu." };
    // Email dan PDF dibuat setelah respons terkirim, satu per satu supaya server tidak terbebani.
    after(async () => {
      const db = getDb();
      for (const s of terbit) await kirimEmailSertifikat(db, s.kode);
    });
    return { status: "berhasil", pesan: `${terbit.length} sertifikat terbit dan sedang dikirim ke email penerimanya.` };
  } catch (e) {
    if (e instanceof GagalKeputusan) return { status: "galat", pesan: e.message };
    console.error("[admin] gagal menerbitkan sertifikat:", e instanceof Error ? e.message : e);
    return { status: "galat", pesan: PESAN_GANGGUAN };
  }
}

"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { ALASAN_MAKS, GagalKeputusan, terimaPembayaran, tolakPembayaran } from "@/lib/admin/keputusan";
import { kirimEmailPerpanjanganDiterima, kirimEmailPerpanjanganDitolak } from "@/lib/anggota/kirim";
import { wajibAdmin } from "@/lib/auth/penjaga";

export type HasilKeputusanBayar = { galat?: string; galatAlasan?: string };

const skema = z.object({
  id: z.coerce.number().int().positive().max(2_147_483_647),
  keputusan: z.enum(["terima", "tolak"]),
  alasan: z.string().trim().max(ALASAN_MAKS, `Alasan paling panjang ${ALASAN_MAKS} karakter.`),
});

/**
 * B9 terima/tolak pembayaran perpanjangan. Menerima memperpanjang berlaku_sampai (hitungPerpanjangan) dalam
 * transaksi yang sama, lalu email hasilnya dikirim (diterima: kartu baru terlampir; ditolak: alasan). Pembayaran
 * pendaftaran baru diputuskan di halaman Periksa pendaftaran (B2).
 */
export async function putuskanPembayaran(_sebelum: HasilKeputusanBayar | null, fd: FormData): Promise<HasilKeputusanBayar> {
  const admin = await wajibAdmin();
  const masukan = skema.safeParse({ id: fd.get("id"), keputusan: fd.get("keputusan"), alasan: fd.get("alasan") ?? "" });
  if (!masukan.success) {
    const alasan = masukan.error.issues.find((i) => i.path[0] === "alasan");
    return alasan ? { galatAlasan: alasan.message } : { galat: "Permintaan tidak valid. Muat ulang halaman lalu coba lagi." };
  }
  const { id, keputusan, alasan } = masukan.data;
  if (keputusan === "tolak" && !alasan) return { galatAlasan: "Tulis alasan penolakan pembayaran." };

  const db = getDb();
  let anggotaId: number;
  try {
    anggotaId =
      keputusan === "terima"
        ? (await terimaPembayaran(db, { pembayaranId: id, adminId: admin.id })).anggotaId
        : (await tolakPembayaran(db, { pembayaranId: id, adminId: admin.id, alasan })).anggotaId;
  } catch (e) {
    if (e instanceof GagalKeputusan) return { galat: e.message };
    console.error("[admin] keputusan pembayaran gagal:", e instanceof Error ? e.message : e);
    return { galat: "Keputusan belum tersimpan karena gangguan di server. Coba lagi beberapa saat lagi." };
  }

  // Email setelah transaksi selesai; gagal kirim tidak membatalkan keputusan, admin diberi tahu.
  let emailGagal = false;
  try {
    if (keputusan === "terima") await kirimEmailPerpanjanganDiterima(db, anggotaId);
    else await kirimEmailPerpanjanganDitolak(db, anggotaId, alasan);
  } catch (e) {
    emailGagal = true;
    console.error("[admin] email hasil perpanjangan gagal dikirim:", e instanceof Error ? e.message : e);
  }
  redirect(`/admin/invoice/${id}?hasil=${keputusan === "terima" ? "diterima" : "ditolak"}${emailGagal ? "&email=gagal" : ""}`);
}

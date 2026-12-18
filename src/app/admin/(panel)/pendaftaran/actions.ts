"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { getDb } from "@/db";
import { emailPenolakan } from "@/emails/keanggotaan";
import { ALASAN_MAKS, GagalKeputusan, setujuiPendaftaran, tolakPendaftaran } from "@/lib/admin/keputusan";
import { kirimEmailSambutan } from "@/lib/anggota/kirim";
import { wajibAdmin } from "@/lib/auth/penjaga";
import { kirimEmail } from "@/lib/email";
import { getSiteUrl } from "@/lib/env";

export type HasilKeputusan = { galat?: string; galatAlasan?: string };

const PESAN_ALASAN = "Tulis alasan penolakan. Alasan ini dikirim ke pendaftar.";

const skema = z.object({
  id: z.coerce.number().int().positive().max(2_147_483_647),
  keputusan: z.enum(["setujui", "tolak"]),
  alasan: z.string().trim().max(ALASAN_MAKS, `Alasan paling panjang ${ALASAN_MAKS} karakter.`),
});

/**
 * B2 "Setujui dan terbitkan" / "Tolak". Keputusan disimpan dalam satu transaksi (lib/admin/keputusan.ts), lalu email
 * dikirim (M1 sambutan atau M2 penolakan). Gagal kirim email tidak membatalkan keputusan; admin diberi tahu.
 */
export async function putuskanPendaftaran(_sebelum: HasilKeputusan | null, fd: FormData): Promise<HasilKeputusan> {
  const admin = await wajibAdmin();
  const masukan = skema.safeParse({ id: fd.get("id"), keputusan: fd.get("keputusan"), alasan: fd.get("alasan") ?? "" });
  if (!masukan.success) {
    const alasan = masukan.error.issues.find((i) => i.path[0] === "alasan");
    return alasan ? { galatAlasan: alasan.message } : { galat: "Permintaan tidak valid. Muat ulang halaman lalu coba lagi." };
  }
  const { id, keputusan, alasan } = masukan.data;
  if (keputusan === "tolak" && !alasan) return { galatAlasan: PESAN_ALASAN };

  const db = getDb();
  let emailGagal = false;
  try {
    if (keputusan === "setujui") {
      const hasil = await setujuiPendaftaran(db, { anggotaId: id, adminId: admin.id });
      try {
        await kirimEmailSambutan(db, hasil.anggotaId);
      } catch (e) {
        emailGagal = true;
        console.error("[admin] email sambutan gagal dikirim:", e instanceof Error ? e.message : e);
      }
    } else {
      const hasil = await tolakPendaftaran(db, { anggotaId: id, adminId: admin.id, alasan });
      try {
        await kirimEmail({ ke: hasil.email, ...emailPenolakan({ nama: hasil.nama, alasan, tautanDaftar: `${getSiteUrl()}/daftar` }) });
      } catch (e) {
        emailGagal = true;
        console.error("[admin] email penolakan gagal dikirim:", e instanceof Error ? e.message : e);
      }
    }
  } catch (e) {
    if (e instanceof GagalKeputusan) return { galat: e.message };
    console.error("[admin] keputusan pendaftaran gagal:", e instanceof Error ? e.message : e);
    return { galat: "Keputusan belum tersimpan karena gangguan di server. Coba lagi beberapa saat lagi." };
  }

  redirect(`/admin/pendaftaran/${id}?hasil=${keputusan === "setujui" ? "disetujui" : "ditolak"}${emailGagal ? "&email=gagal" : ""}`);
}

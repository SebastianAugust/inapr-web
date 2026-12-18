"use server";

import { refresh } from "next/cache";
import type { HasilForm } from "@/components/admin/formulir";
import { getDb } from "@/db";
import { PESAN_GANGGUAN, PESAN_PERIKSA, PESAN_TIDAK_SAH, teksForm } from "@/lib/admin/form-server";
import { galatPerField } from "@/lib/admin/konten-aturan";
import { simpanPengaturan, simpanTandaTangan } from "@/lib/admin/pengaturan";
import { FIELD_KARTU, KARTU_PENGATURAN, type KartuPengaturan } from "@/lib/admin/pengaturan-aturan";
import { bacaUnggahan, batasUnggahSaatIni } from "@/lib/admin/unggah-admin";
import { batasKerasUnggah } from "@/lib/storage/batas";
import { wajibSuperadmin } from "@/lib/auth/penjaga";

/**
 * B4: simpan satu kartu pengaturan (biaya dan rekening, masa berlaku, penandatangan, batas unggahan). Hanya
 * superadmin. Nilai divalidasi rentangnya dengan zod; setiap kunci yang berubah dicatat di audit.
 */
export async function simpanPengaturanAksi(_sebelum: HasilForm | null, fd: FormData): Promise<HasilForm> {
  const admin = await wajibSuperadmin();
  const kartu = teksForm(fd, "kartu");
  if (!Object.hasOwn(KARTU_PENGATURAN, kartu)) return { status: "galat", pesan: PESAN_TIDAK_SAH };
  const k = kartu as KartuPengaturan;
  const masukan = Object.fromEntries(FIELD_KARTU[k].map((f) => [f, teksForm(fd, f)]));
  const r = KARTU_PENGATURAN[k].safeParse(masukan);
  if (!r.success) return { status: "galat", pesan: PESAN_PERIKSA, galat: galatPerField(r.error) };
  // Batas keras server bergantung pada penyimpanan (lokal 5 MB, Vercel Blob 4 MB), jadi diperiksa di sini juga.
  const maksMb = Math.floor(batasKerasUnggah() / 1024 / 1024);
  if (k === "unggahan" && "batas_upload_mb" in r.data && Number(r.data.batas_upload_mb) > maksMb) {
    const pesan = `Batas ukuran berkas maksimal ${maksMb} MB di server ini.`;
    return { status: "galat", pesan: PESAN_PERIKSA, galat: { batas_upload_mb: pesan } };
  }

  const db = getDb();
  try {
    let ttdBerubah = false;
    if (k === "penandatangan") {
      const ttd = await bacaUnggahan(fd.get("ttd"), { boleh: ["png"], batasByte: await batasUnggahSaatIni(db), nama: "Tanda tangan" });
      if (ttd.status === "galat") return { status: "galat", pesan: PESAN_PERIKSA, galat: { ttd: ttd.pesan } };
      if (ttd.status === "ok") {
        await simpanTandaTangan(db, { adminId: admin.id, isi: ttd.berkas.isi });
        ttdBerubah = true;
      }
    }
    const berubah = await simpanPengaturan(db, { adminId: admin.id, nilai: r.data });
    refresh();
    return { status: "berhasil", pesan: berubah.length || ttdBerubah ? "Pengaturan tersimpan." : "Tidak ada perubahan." };
  } catch (e) {
    console.error("[admin] gagal menyimpan pengaturan:", e instanceof Error ? e.message : e);
    return { status: "galat", pesan: PESAN_GANGGUAN };
  }
}

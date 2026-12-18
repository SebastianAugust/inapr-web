"use server";

import { redirect } from "next/navigation";
import type { HasilForm } from "@/components/admin/formulir";
import { getDb } from "@/db";
import { idForm, PESAN_GANGGUAN, PESAN_PERIKSA, PESAN_TIDAK_SAH, teksForm } from "@/lib/admin/form-server";
import { GagalKeputusan } from "@/lib/admin/keputusan";
import { hapusPublikasi, simpanPublikasi } from "@/lib/admin/konten";
import { FILTER_PUBLIKASI, galatPerField, skemaPublikasi } from "@/lib/admin/konten-aturan";
import { bacaUnggahan, batasUnggahSaatIni } from "@/lib/admin/unggah-admin";
import { wajibAdmin } from "@/lib/auth/penjaga";
import { tanggalJakarta } from "@/lib/domain/tanggal";
import { hrefDenganKueri, pilihan } from "@/lib/publik/parameter";

/** B8: simpan draf atau terbitkan publikasi. PDF dicek dari isi berkas (magic bytes). */
export async function simpanPublikasiAksi(_sebelum: HasilForm | null, fd: FormData): Promise<HasilForm> {
  const admin = await wajibAdmin();
  const id = idForm(fd);
  if (id === null) return { status: "galat", pesan: PESAN_TIDAK_SAH };
  const status = teksForm(fd, "status") === "terbit" ? "terbit" : "draf";
  const tahunIni = Number(tanggalJakarta(new Date()).slice(0, 4));
  const r = skemaPublikasi(tahunIni).safeParse({
    jenis: teksForm(fd, "jenis"),
    judul: teksForm(fd, "judul"),
    penulis: teksForm(fd, "penulis"),
    tahun: teksForm(fd, "tahun"),
    doi: teksForm(fd, "doi"),
    status,
  });
  if (!r.success) return { status: "galat", pesan: PESAN_PERIKSA, galat: galatPerField(r.error) };

  const db = getDb();
  let hasilId: number;
  try {
    const pdf = await bacaUnggahan(fd.get("pdf"), { boleh: ["pdf"], batasByte: await batasUnggahSaatIni(db), nama: "Berkas PDF" });
    if (pdf.status === "galat") return { status: "galat", pesan: PESAN_PERIKSA, galat: { pdf: pdf.pesan } };
    const h = await simpanPublikasi(db, {
      id: id ?? null,
      adminId: admin.id,
      data: r.data,
      pdf: { baru: pdf.status === "ok" ? pdf.berkas : null, hapus: fd.get("hapusPdf") === "ya" },
    });
    hasilId = h.id;
  } catch (e) {
    if (e instanceof GagalKeputusan) return { status: "galat", pesan: e.message };
    console.error("[admin] gagal menyimpan publikasi:", e instanceof Error ? e.message : e);
    return { status: "galat", pesan: PESAN_GANGGUAN };
  }
  const f = pilihan(teksForm(fd, "filter"), FILTER_PUBLIKASI);
  redirect(hrefDenganKueri("/admin/publikasi", { jenis: f === "semua" ? undefined : f, ubah: hasilId, hasil: status === "terbit" ? "terbit" : "disimpan" }));
}

export async function hapusPublikasiAksi(_sebelum: HasilForm | null, fd: FormData): Promise<HasilForm> {
  const admin = await wajibAdmin();
  const id = idForm(fd);
  if (!id) return { status: "galat", pesan: PESAN_TIDAK_SAH };
  try {
    await hapusPublikasi(getDb(), { id, adminId: admin.id });
  } catch (e) {
    if (e instanceof GagalKeputusan) return { status: "galat", pesan: e.message };
    console.error("[admin] gagal menghapus publikasi:", e instanceof Error ? e.message : e);
    return { status: "galat", pesan: PESAN_GANGGUAN };
  }
  redirect("/admin/publikasi?hasil=dihapus");
}

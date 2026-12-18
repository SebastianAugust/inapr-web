"use server";

import { redirect } from "next/navigation";
import type { HasilForm } from "@/components/admin/formulir";
import { getDb } from "@/db";
import { FILTER_KEGIATAN, galatPerField, skemaKegiatan } from "@/lib/admin/konten-aturan";
import { hapusKegiatan, simpanKegiatan } from "@/lib/admin/konten";
import { galatDuplikat, idForm, PESAN_GANGGUAN, PESAN_PERIKSA, PESAN_TIDAK_SAH, teksForm } from "@/lib/admin/form-server";
import { GagalKeputusan } from "@/lib/admin/keputusan";
import { bacaUnggahan, batasUnggahSaatIni } from "@/lib/admin/unggah-admin";
import { wajibAdmin } from "@/lib/auth/penjaga";
import { hrefDenganKueri, pilihan } from "@/lib/publik/parameter";

/** Filter daftar yang sedang dibuka, dipertahankan setelah simpan/hapus. */
function filterKembali(fd: FormData) {
  const f = pilihan(teksForm(fd, "filter"), FILTER_KEGIATAN);
  return f === "semua" ? undefined : f;
}

/** B6: simpan draf atau terbitkan kegiatan (baru atau ubah). */
export async function simpanKegiatanAksi(_sebelum: HasilForm | null, fd: FormData): Promise<HasilForm> {
  const admin = await wajibAdmin();
  const id = idForm(fd);
  if (id === null) return { status: "galat", pesan: PESAN_TIDAK_SAH };
  const status = teksForm(fd, "status") === "terbit" ? "terbit" : "draf";
  const r = skemaKegiatan.safeParse({
    judul: teksForm(fd, "judul"),
    jenis: teksForm(fd, "jenis"),
    tanggal: teksForm(fd, "tanggal"),
    jam: teksForm(fd, "jam"),
    lokasiAtauTautan: teksForm(fd, "lokasiAtauTautan"),
    kuota: teksForm(fd, "kuota"),
    deskripsi: teksForm(fd, "deskripsi"),
    tampilDiBeranda: fd.get("tampilDiBeranda") === "ya",
    sertifikatAktif: fd.get("sertifikatAktif") === "ya",
    status,
  });
  if (!r.success) return { status: "galat", pesan: PESAN_PERIKSA, galat: galatPerField(r.error) };

  const db = getDb();
  let hasilId: number;
  try {
    const gambar = await bacaUnggahan(fd.get("gambar"), { boleh: ["jpg", "png"], batasByte: await batasUnggahSaatIni(db), nama: "Gambar" });
    if (gambar.status === "galat") return { status: "galat", pesan: PESAN_PERIKSA, galat: { gambar: gambar.pesan } };
    const h = await simpanKegiatan(db, {
      id: id ?? null,
      adminId: admin.id,
      data: r.data,
      gambar: { baru: gambar.status === "ok" ? gambar.berkas : null, hapus: fd.get("hapusGambar") === "ya" },
    });
    hasilId = h.id;
  } catch (e) {
    if (e instanceof GagalKeputusan) return { status: "galat", pesan: e.message };
    if (galatDuplikat(e)) return { status: "galat", pesan: "Kegiatan lain baru saja memakai judul yang sama. Simpan sekali lagi." };
    console.error("[admin] gagal menyimpan kegiatan:", e instanceof Error ? e.message : e);
    return { status: "galat", pesan: PESAN_GANGGUAN };
  }
  redirect(hrefDenganKueri("/admin/kegiatan", { status: filterKembali(fd), ubah: hasilId, hasil: status === "terbit" ? "terbit" : "disimpan" }));
}

/** B6: hapus kegiatan yang belum punya pendaftar. */
export async function hapusKegiatanAksi(_sebelum: HasilForm | null, fd: FormData): Promise<HasilForm> {
  const admin = await wajibAdmin();
  const id = idForm(fd);
  if (!id) return { status: "galat", pesan: PESAN_TIDAK_SAH };
  try {
    await hapusKegiatan(getDb(), { id, adminId: admin.id });
  } catch (e) {
    if (e instanceof GagalKeputusan) return { status: "galat", pesan: e.message };
    console.error("[admin] gagal menghapus kegiatan:", e instanceof Error ? e.message : e);
    return { status: "galat", pesan: PESAN_GANGGUAN };
  }
  redirect("/admin/kegiatan?hasil=dihapus");
}

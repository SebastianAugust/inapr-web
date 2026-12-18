"use server";

import { redirect } from "next/navigation";
import type { HasilForm } from "@/components/admin/formulir";
import { getDb } from "@/db";
import { galatDuplikat, idForm, PESAN_GANGGUAN, PESAN_PERIKSA, PESAN_TIDAK_SAH, teksForm } from "@/lib/admin/form-server";
import { GagalKeputusan } from "@/lib/admin/keputusan";
import { hapusBerita, simpanBerita } from "@/lib/admin/konten";
import { FILTER_BERITA, galatPerField, skemaBerita } from "@/lib/admin/konten-aturan";
import { bacaUnggahan, batasUnggahSaatIni } from "@/lib/admin/unggah-admin";
import { wajibAdmin } from "@/lib/auth/penjaga";
import { hrefDenganKueri, pilihan } from "@/lib/publik/parameter";

/** B7: simpan draf atau terbitkan berita (sekarang atau terjadwal). Sampul: JPG/PNG, dicek dari isi berkas. */
export async function simpanBeritaAksi(_sebelum: HasilForm | null, fd: FormData): Promise<HasilForm> {
  const admin = await wajibAdmin();
  const id = idForm(fd);
  if (id === null) return { status: "galat", pesan: PESAN_TIDAK_SAH };
  const status = teksForm(fd, "status") === "terbit" ? "terbit" : "draf";
  const r = skemaBerita.safeParse({
    judul: teksForm(fd, "judul"),
    kategori: teksForm(fd, "kategori"),
    isi: teksForm(fd, "isi"),
    waktuTerbit: teksForm(fd, "waktuTerbit") === "jadwal" ? "jadwal" : "sekarang",
    tanggalTerbit: teksForm(fd, "tanggalTerbit"),
    jamTerbit: teksForm(fd, "jamTerbit"),
    status,
  });
  if (!r.success) return { status: "galat", pesan: PESAN_PERIKSA, galat: galatPerField(r.error) };

  const db = getDb();
  let hasilId: number;
  try {
    const sampul = await bacaUnggahan(fd.get("sampul"), { boleh: ["jpg", "png"], batasByte: await batasUnggahSaatIni(db), nama: "Gambar sampul" });
    if (sampul.status === "galat") return { status: "galat", pesan: PESAN_PERIKSA, galat: { sampul: sampul.pesan } };
    const h = await simpanBerita(db, {
      id: id ?? null,
      admin: { id: admin.id, nama: admin.nama },
      data: r.data,
      sampul: { baru: sampul.status === "ok" ? sampul.berkas : null, hapus: fd.get("hapusSampul") === "ya" },
    });
    hasilId = h.id;
  } catch (e) {
    if (e instanceof GagalKeputusan) return { status: "galat", pesan: e.message };
    if (galatDuplikat(e)) return { status: "galat", pesan: "Berita lain baru saja memakai judul yang sama. Simpan sekali lagi." };
    console.error("[admin] gagal menyimpan berita:", e instanceof Error ? e.message : e);
    return { status: "galat", pesan: PESAN_GANGGUAN };
  }
  const f = pilihan(teksForm(fd, "filter"), FILTER_BERITA);
  const hasil = status === "draf" ? "disimpan" : r.data.jadwal && r.data.jadwal.getTime() > Date.now() ? "dijadwalkan" : "terbit";
  redirect(hrefDenganKueri("/admin/berita", { status: f === "semua" ? undefined : f, ubah: hasilId, hasil }));
}

export async function hapusBeritaAksi(_sebelum: HasilForm | null, fd: FormData): Promise<HasilForm> {
  const admin = await wajibAdmin();
  const id = idForm(fd);
  if (!id) return { status: "galat", pesan: PESAN_TIDAK_SAH };
  try {
    await hapusBerita(getDb(), { id, adminId: admin.id });
  } catch (e) {
    if (e instanceof GagalKeputusan) return { status: "galat", pesan: e.message };
    console.error("[admin] gagal menghapus berita:", e instanceof Error ? e.message : e);
    return { status: "galat", pesan: PESAN_GANGGUAN };
  }
  redirect("/admin/berita?hasil=dihapus");
}

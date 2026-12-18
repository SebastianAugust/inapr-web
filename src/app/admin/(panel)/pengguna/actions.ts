"use server";

import { redirect } from "next/navigation";
import type { HasilForm } from "@/components/admin/formulir";
import { getDb } from "@/db";
import { emailUndanganPengurus } from "@/emails/auth";
import { galatDuplikat, idForm, PESAN_GANGGUAN, PESAN_PERIKSA, PESAN_TIDAK_SAH, teksForm } from "@/lib/admin/form-server";
import { GagalKeputusan } from "@/lib/admin/keputusan";
import { galatPerField } from "@/lib/admin/konten-aturan";
import { EmailPenggunaDipakai, kirimUlangUndangan, ubahPengguna, undangPengguna } from "@/lib/admin/pengguna";
import { LABEL_PERAN, skemaUbahPengguna, skemaUndang, UNDANGAN_BERLAKU_JAM } from "@/lib/admin/pengguna-aturan";
import type { PeranAdmin } from "@/lib/auth/aturan";
import { wajibSuperadmin } from "@/lib/auth/penjaga";
import { kirimEmail } from "@/lib/email";
import { getSiteUrl } from "@/lib/env";

/** Kirim email undangan; gagal kirim tidak membatalkan undangan (admin bisa menekan "Kirim ulang"). */
async function kirimUndangan(a: { nama: string; email: string; peran: PeranAdmin; token: string; pengundang: string }): Promise<boolean> {
  try {
    await kirimEmail({
      ke: a.email,
      ...emailUndanganPengurus({
        nama: a.nama,
        pengundang: a.pengundang,
        peran: LABEL_PERAN[a.peran],
        tautan: `${getSiteUrl()}/admin/lupa-kata-sandi?token=${a.token}`,
        jam: UNDANGAN_BERLAKU_JAM,
      }),
    });
    return true;
  } catch (e) {
    console.error("[admin] email undangan gagal dikirim:", e instanceof Error ? e.message : e);
    return false;
  }
}

/** B11 "Undang pengurus": buat akun dan kirim tautan pembuatan kata sandi. Hanya superadmin. */
export async function undangAksi(_sebelum: HasilForm | null, fd: FormData): Promise<HasilForm> {
  const admin = await wajibSuperadmin();
  const r = skemaUndang.safeParse({ nama: teksForm(fd, "nama"), email: teksForm(fd, "email"), peran: teksForm(fd, "peran") });
  if (!r.success) return { status: "galat", pesan: PESAN_PERIKSA, galat: galatPerField(r.error) };
  let id: number;
  let terkirim: boolean;
  try {
    const h = await undangPengguna(getDb(), { adminId: admin.id, ...r.data });
    id = h.id;
    terkirim = await kirimUndangan({ ...r.data, token: h.token, pengundang: admin.nama });
  } catch (e) {
    if (e instanceof EmailPenggunaDipakai || galatDuplikat(e)) return { status: "galat", pesan: PESAN_PERIKSA, galat: { email: "Email ini sudah terdaftar sebagai pengurus." } };
    console.error("[admin] gagal mengundang pengurus:", e instanceof Error ? e.message : e);
    return { status: "galat", pesan: PESAN_GANGGUAN };
  }
  redirect(`/admin/pengguna?ubah=${id}&hasil=diundang${terkirim ? "" : "&email=gagal"}`);
}

/** B11 "Kirim ulang": tautan undangan baru untuk pengurus yang belum pernah masuk. */
export async function kirimUlangAksi(fd: FormData): Promise<void> {
  const admin = await wajibSuperadmin();
  const id = idForm(fd);
  if (!id) redirect("/admin/pengguna");
  let tujuan: string;
  try {
    const h = await kirimUlangUndangan(getDb(), { adminId: admin.id, id });
    const terkirim = await kirimUndangan({ ...h, pengundang: admin.nama });
    tujuan = `/admin/pengguna?hasil=terkirim${terkirim ? "" : "&email=gagal"}`;
  } catch (e) {
    if (!(e instanceof GagalKeputusan)) console.error("[admin] gagal mengirim ulang undangan:", e instanceof Error ? e.message : e);
    tujuan = "/admin/pengguna?hasil=gagal-kirim";
  }
  redirect(tujuan);
}

/** B11 "Ubah": peran dan keaktifan. Tidak boleh menurunkan/menonaktifkan diri sendiri; minimal satu superadmin aktif. */
export async function ubahPenggunaAksi(_sebelum: HasilForm | null, fd: FormData): Promise<HasilForm> {
  const admin = await wajibSuperadmin();
  const id = idForm(fd);
  if (!id) return { status: "galat", pesan: PESAN_TIDAK_SAH };
  const r = skemaUbahPengguna.safeParse({ peran: teksForm(fd, "peran"), aktif: teksForm(fd, "aktif") === "ya" });
  if (!r.success) return { status: "galat", pesan: PESAN_PERIKSA, galat: galatPerField(r.error) };
  try {
    const h = await ubahPengguna(getDb(), { adminId: admin.id, id, ...r.data });
    if (!h.berubah) return { status: "berhasil", pesan: "Tidak ada perubahan." };
  } catch (e) {
    if (e instanceof GagalKeputusan) return { status: "galat", pesan: e.message };
    console.error("[admin] gagal mengubah pengurus:", e instanceof Error ? e.message : e);
    return { status: "galat", pesan: PESAN_GANGGUAN };
  }
  redirect(`/admin/pengguna?ubah=${id}&hasil=diubah`);
}

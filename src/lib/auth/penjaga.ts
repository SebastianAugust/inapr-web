// Penjaga akses di server. Proxy (src/proxy.ts) hanya mengalihkan secara optimistis berdasarkan ada/tidaknya cookie;
// keputusan sebenarnya selalu di sini: setiap page, Server Function, dan Route Handler yang dilindungi WAJIB memanggil
// salah satu penjaga ini sendiri (layout saja tidak cukup).
import "server-only";
import { and, eq, gt } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { getDb } from "@/db";
import { anggota, penggunaAdmin, sesi } from "@/db/schema";
import { peranMemenuhi, type PeranAdmin } from "./aturan";
import { idSesiSaatIni } from "./sesi";

export type AdminMasuk = { id: number; nama: string; email: string; peran: PeranAdmin };
export type AnggotaMasuk = {
  id: number;
  nama: string;
  email: string;
  nomorAnggota: string | null;
  disetujuiPada: Date | null;
  berlakuSampai: string | null;
};

/** Admin yang sedang masuk (sesi berlaku, akun aktif), atau null. Satu kueri per permintaan. */
export const adminSaatIni = cache(async (): Promise<AdminMasuk | null> => {
  await connection(); // data per permintaan: jangan pernah diprerender
  const id = await idSesiSaatIni("admin");
  if (!id) return null;
  const [baris] = await getDb()
    .select({ id: penggunaAdmin.id, nama: penggunaAdmin.nama, email: penggunaAdmin.email, peran: penggunaAdmin.peran })
    .from(sesi)
    .innerJoin(penggunaAdmin, eq(penggunaAdmin.id, sesi.subjekId))
    .where(and(eq(sesi.id, id), eq(sesi.jenis, "admin"), gt(sesi.kedaluwarsa, new Date()), eq(penggunaAdmin.aktif, true)))
    .limit(1);
  return baris ?? null;
});

/** Anggota yang sedang masuk (sesi berlaku, pendaftaran disetujui), atau null. */
export const anggotaSaatIni = cache(async (): Promise<AnggotaMasuk | null> => {
  await connection();
  const id = await idSesiSaatIni("anggota");
  if (!id) return null;
  const [baris] = await getDb()
    .select({
      id: anggota.id,
      nama: anggota.nama,
      email: anggota.email,
      nomorAnggota: anggota.nomorAnggota,
      disetujuiPada: anggota.disetujuiPada,
      berlakuSampai: anggota.berlakuSampai,
    })
    .from(sesi)
    .innerJoin(anggota, eq(anggota.id, sesi.subjekId))
    .where(
      and(eq(sesi.id, id), eq(sesi.jenis, "anggota"), gt(sesi.kedaluwarsa, new Date()), eq(anggota.statusPendaftaran, "disetujui")),
    )
    .limit(1);
  return baris ?? null;
});

/** Wajib admin (peran apa pun). Belum masuk: dialihkan ke /admin/masuk. */
export async function wajibAdmin(): Promise<AdminMasuk> {
  const a = await adminSaatIni();
  if (!a) redirect("/admin/masuk");
  return a;
}

/**
 * Wajib superadmin (Pengaturan, Pengguna). Admin biasa mendapat halaman "tidak ditemukan" dan isi tidak pernah
 * dirender. Catatan: dengan Cache Components pemeriksaan ini berjalan setelah kerangka halaman terkirim, sehingga
 * status HTTP tetap 200 (Next menambahkan noindex); yang dijamin adalah isinya tidak bocor.
 */
export async function wajibSuperadmin(): Promise<AdminMasuk> {
  const a = await wajibAdmin();
  if (!peranMemenuhi(a.peran, "superadmin")) notFound();
  return a;
}

/** Wajib anggota yang disetujui. Belum masuk: dialihkan ke /masuk. */
export async function wajibAnggota(): Promise<AnggotaMasuk> {
  const a = await anggotaSaatIni();
  if (!a) redirect("/masuk");
  return a;
}

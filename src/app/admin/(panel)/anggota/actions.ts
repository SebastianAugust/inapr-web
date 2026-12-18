"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { getDb } from "@/db";
import { idDariParam } from "@/lib/admin/aturan";
import { skemaDataAnggota, tambahAnggotaManual, ubahAnggota, type DataAnggota } from "@/lib/admin/anggota";
import { GagalKeputusan } from "@/lib/admin/keputusan";
import { kirimEmailSambutan } from "@/lib/anggota/kirim";
import { wajibAdmin } from "@/lib/auth/penjaga";

export type HasilFormAnggota = {
  status: "berhasil" | "galat";
  pesan: string;
  galat?: Partial<Record<keyof DataAnggota, string>>;
};

function dataDari(fd: FormData) {
  const teks = (k: string) => {
    const v = fd.get(k);
    return typeof v === "string" ? v : "";
  };
  return {
    nama: teks("nama"),
    email: teks("email"),
    institusi: teks("institusi"),
    telepon: teks("telepon"),
    areaRiset: fd.getAll("areaRiset").filter((v): v is string => typeof v === "string"),
    profilSingkat: teks("profilSingkat"),
    tampilDiDirektori: fd.get("tampilDiDirektori") === "ya",
  };
}

function periksa(fd: FormData): { data: DataAnggota } | { hasil: HasilFormAnggota } {
  const r = skemaDataAnggota.safeParse(dataDari(fd));
  if (r.success) return { data: r.data };
  const galat: HasilFormAnggota["galat"] = {};
  for (const i of r.error.issues) {
    const f = i.path[0] as keyof DataAnggota;
    galat[f] ??= i.message;
  }
  return { hasil: { status: "galat", pesan: "Ada isian yang perlu diperbaiki.", galat } };
}

function duplikat(e: unknown): boolean {
  for (let g: unknown = e, i = 0; g && typeof g === "object" && i < 5; i++) {
    if ((g as { errno?: unknown }).errno === 1062) return true;
    g = (g as { cause?: unknown }).cause;
  }
  return false;
}

const PESAN_EMAIL_DIPAKAI = "Email ini sudah dipakai anggota atau pendaftar lain.";

/** Simpan perubahan data anggota (detail anggota B5). */
export async function simpanAnggota(_sebelum: HasilFormAnggota | null, fd: FormData): Promise<HasilFormAnggota> {
  const admin = await wajibAdmin();
  const id = idDariParam(String(fd.get("id") ?? ""));
  if (id === null) return { status: "galat", pesan: "Permintaan tidak valid. Muat ulang halaman lalu coba lagi." };
  const p = periksa(fd);
  if ("hasil" in p) return p.hasil;
  try {
    const { berubah } = await ubahAnggota(getDb(), { id, adminId: admin.id, data: p.data });
    refresh();
    return { status: "berhasil", pesan: berubah.length ? "Perubahan tersimpan." : "Tidak ada perubahan." };
  } catch (e) {
    if (e instanceof GagalKeputusan || duplikat(e)) {
      const pesan = e instanceof GagalKeputusan ? e.message : PESAN_EMAIL_DIPAKAI;
      return { status: "galat", pesan, galat: pesan === PESAN_EMAIL_DIPAKAI ? { email: pesan } : undefined };
    }
    console.error("[admin] ubah anggota gagal:", e instanceof Error ? e.message : e);
    return { status: "galat", pesan: "Perubahan belum tersimpan karena gangguan di server. Coba lagi beberapa saat lagi." };
  }
}

/** B5 "Tambah anggota manual": anggota langsung disetujui, lalu email sambutan (M1) dikirim. */
export async function tambahAnggota(_sebelum: HasilFormAnggota | null, fd: FormData): Promise<HasilFormAnggota> {
  const admin = await wajibAdmin();
  const p = periksa(fd);
  if ("hasil" in p) return p.hasil;
  const db = getDb();
  let id: number;
  let emailGagal = false;
  try {
    const hasil = await tambahAnggotaManual(db, { adminId: admin.id, data: p.data });
    id = hasil.id;
    try {
      await kirimEmailSambutan(db, hasil.id);
    } catch (e) {
      emailGagal = true;
      console.error("[admin] email sambutan (anggota manual) gagal dikirim:", e instanceof Error ? e.message : e);
    }
  } catch (e) {
    if (e instanceof GagalKeputusan || duplikat(e)) {
      const pesan = e instanceof GagalKeputusan ? e.message : PESAN_EMAIL_DIPAKAI;
      return { status: "galat", pesan, galat: pesan === PESAN_EMAIL_DIPAKAI ? { email: pesan } : undefined };
    }
    console.error("[admin] tambah anggota gagal:", e instanceof Error ? e.message : e);
    return { status: "galat", pesan: "Anggota belum tersimpan karena gangguan di server. Coba lagi beberapa saat lagi." };
  }
  redirect(`/admin/anggota/${id}?hasil=ditambah${emailGagal ? "&email=gagal" : ""}`);
}

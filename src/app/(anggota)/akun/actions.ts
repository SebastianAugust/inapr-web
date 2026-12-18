"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { getDb } from "@/db";
import { simpanProfil } from "@/lib/anggota/layanan";
import { wajibAnggota } from "@/lib/auth/penjaga";
import { skemaDataDiri } from "@/lib/pendaftaran/skema";

export type HasilProfil =
  | { status: "awal" }
  | { status: "tersimpan" }
  | { status: "galat"; pesan: string; galat?: Partial<Record<"nama" | "institusi" | "telepon", string>> };

const skema = skemaDataDiri.pick({ nama: true, institusi: true, telepon: true }).extend({ tampilDiDirektori: z.boolean() });

/** H2 "Simpan perubahan": hanya baris milik anggota yang sedang masuk (id dari sesi, bukan dari formulir). */
export async function simpanProfilAksi(_sebelum: HasilProfil, fd: FormData): Promise<HasilProfil> {
  const a = await wajibAnggota();
  const teks = (k: string) => {
    const v = fd.get(k);
    return typeof v === "string" ? v : "";
  };
  const hasil = skema.safeParse({ nama: teks("nama"), institusi: teks("institusi"), telepon: teks("telepon"), tampilDiDirektori: fd.get("tampilDiDirektori") === "1" });
  if (!hasil.success) {
    const galat: Partial<Record<"nama" | "institusi" | "telepon", string>> = {};
    for (const i of hasil.error.issues) {
      const k = i.path[0];
      if ((k === "nama" || k === "institusi" || k === "telepon") && !galat[k]) galat[k] = i.message;
    }
    return { status: "galat", pesan: "Ada isian yang perlu diperbaiki.", galat };
  }
  try {
    await simpanProfil(getDb(), a.id, hasil.data);
  } catch (e) {
    console.error("[akun] simpan profil gagal:", e instanceof Error ? e.message : e);
    return { status: "galat", pesan: "Perubahan belum tersimpan karena gangguan di server. Coba lagi beberapa saat lagi." };
  }
  refresh();
  return { status: "tersimpan" };
}

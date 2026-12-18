"use server";

import { refresh } from "next/cache";
import { getDb } from "@/db";
import { ajukanPerpanjangan, GagalPerpanjang } from "@/lib/anggota/layanan";
import { wajibAnggota } from "@/lib/auth/penjaga";
import { pembatas } from "@/lib/batas-laju";
import { hapusBerkasPrivat, simpanBerkasPrivat } from "@/lib/berkas-privat";
import { bacaBerkasForm } from "@/lib/pendaftaran/berkas-form";
import { ambilPengaturanDaftar } from "@/lib/pendaftaran/data";

export type HasilPerpanjang = { status: "awal" } | { status: "terkirim" } | { status: "galat"; pesan: string; galatBukti?: string };

/** Maksimal 10 kiriman per anggota per jam (salah unggah lalu ulang tetap bisa). */
const BATAS = 10;
const JENDELA_MS = 60 * 60 * 1000;

/**
 * H4 "Kirim bukti": simpan bukti (aturan unggah sama dengan N2) lalu buat pembayaran `perpanjang` berstatus
 * `menunggu` untuk anggota yang sedang masuk. Diperiksa admin di Invoice (B9).
 */
export async function kirimBuktiPerpanjangan(_sebelum: HasilPerpanjang, fd: FormData): Promise<HasilPerpanjang> {
  const a = await wajibAnggota();
  if (!(await pembatas("perpanjang", BATAS, JENDELA_MS).coba(`anggota:${a.id}`))) {
    return { status: "galat", pesan: "Terlalu banyak percobaan. Coba lagi sekitar satu jam lagi." };
  }
  let batasByte: number;
  try {
    batasByte = (await ambilPengaturanDaftar()).batasUnggahByte;
  } catch (e) {
    console.error("[perpanjang] gagal membaca pengaturan:", e instanceof Error ? e.message : e);
    return { status: "galat", pesan: "Bukti belum terkirim karena gangguan di server. Coba lagi beberapa saat lagi." };
  }
  const bukti = await bacaBerkasForm(fd, "bukti", batasByte);
  if (!bukti.berkas) return { status: "galat", pesan: "Periksa berkas bukti pembayaran.", galatBukti: bukti.galat };

  let path: string | null = null;
  try {
    path = await simpanBerkasPrivat(bukti.berkas.isi, "bukti", bukti.berkas.jenis);
    await ajukanPerpanjangan(getDb(), { anggotaId: a.id, buktiPath: path });
  } catch (e) {
    await hapusBerkasPrivat(path);
    if (e instanceof GagalPerpanjang) return { status: "galat", pesan: e.message };
    console.error("[perpanjang] gagal menyimpan:", e instanceof Error ? e.message : e);
    return { status: "galat", pesan: "Bukti belum terkirim karena gangguan di server. Coba lagi beberapa saat lagi." };
  }
  refresh();
  return { status: "terkirim" };
}

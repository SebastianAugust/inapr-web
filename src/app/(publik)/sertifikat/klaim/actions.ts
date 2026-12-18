"use server";

import { after } from "next/server";
import { getDb } from "@/db";
import { GagalKeputusan } from "@/lib/admin/keputusan";
import { pembatas } from "@/lib/batas-laju";
import { hashIp, ipKlien } from "@/lib/ip";
import { bacaAturanKeanggotaan } from "@/lib/pengaturan-db";
import { skemaKlaim } from "@/lib/sertifikat/aturan";
import { buatTokenUnduh, klaimSertifikat, sertifikatDenganKode, type HasilKlaimLengkap } from "@/lib/sertifikat/layanan";
import { kirimEmailSertifikat } from "@/lib/sertifikat/kirim";
import type { HasilKlaimForm } from "./jenis";

const PESAN_GANGGUAN = "Sertifikat belum bisa diperiksa karena gangguan di server. Coba lagi beberapa saat lagi.";

/** N6 "Cek sertifikat". */
export async function klaimAksi(_sebelum: HasilKlaimForm, fd: FormData): Promise<HasilKlaimForm> {
  const nilai = { email: String(fd.get("email") ?? "").slice(0, 300), kegiatan: String(fd.get("kegiatan") ?? "").slice(0, 20) };
  const r = skemaKlaim.safeParse(nilai);
  if (!r.success) {
    const galat: Partial<Record<"email" | "kegiatan", string>> = {};
    for (const isu of r.error.issues) {
      const k = isu.path[0];
      if ((k === "email" || k === "kegiatan") && !galat[k]) galat[k] = isu.message;
    }
    return { status: "galat", pesan: "Ada isian yang perlu diperbaiki.", galat, nilai };
  }

  const ip = hashIp(await ipKlien(), "klaim");
  if (!(await pembatas("klaim-ip", 20, 15 * 60_000).coba(ip)) || !(await pembatas("klaim-email", 10, 15 * 60_000).coba(r.data.email))) {
    return { status: "galat", pesan: "Terlalu banyak percobaan. Coba lagi sekitar 15 menit lagi.", nilai };
  }

  const db = getDb();
  let h: HasilKlaimLengkap;
  try {
    h = await klaimSertifikat(db, { email: r.data.email, kegiatanId: r.data.kegiatan });
  } catch (e) {
    if (e instanceof GagalKeputusan) return { status: "galat", pesan: e.message, nilai };
    console.error("[klaim] gagal:", e instanceof Error ? e.message : e);
    return { status: "galat", pesan: PESAN_GANGGUAN, nilai };
  }

  if (h.hasil === "bukan-anggota" || h.hasil === "kedaluwarsa" || h.hasil === "belum-hadir") return { status: h.hasil, nilai };

  if (h.hasil === "sudah-terbit") {
    // Kode tidak ditampilkan ke siapa pun yang mengetik email; PDF dikirim ulang ke pemilik email (dibatasi).
    const kode = h.kode;
    if (await pembatas("klaim-kirim-ulang", 2, 60 * 60_000).coba(kode)) after(() => kirimEmailSertifikat(getDb(), kode));
    return { status: "sudah-terbit", nilai };
  }

  const d = await sertifikatDenganKode(db, h.kode);
  if (!d) return { status: "galat", pesan: PESAN_GANGGUAN, nilai };
  const aturan = await bacaAturanKeanggotaan(db);
  const kode = h.kode;
  after(() => kirimEmailSertifikat(getDb(), kode));
  return {
    status: "terbit",
    nilai,
    tautan: `/sertifikat/unduh?t=${encodeURIComponent(buatTokenUnduh(kode))}`,
    pratinjau: {
      nama: d.nama,
      nomorAnggota: d.nomorAnggota ?? "-",
      judul: d.judulKegiatan,
      tanggal: d.tanggalKegiatan.toISOString(),
      kode: d.kode,
      jabatan: aturan.penandatangan.jabatan,
    },
  };
}


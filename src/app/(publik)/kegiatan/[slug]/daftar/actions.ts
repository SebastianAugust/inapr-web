"use server";

import { after } from "next/server";
import { getDb } from "@/db";
import { emailKonfirmasiWebinar } from "@/emails/kegiatan";
import { pembatas } from "@/lib/batas-laju";
import { kirimEmailDiam } from "@/lib/email";
import { getSiteUrl } from "@/lib/env";
import { hashIp, ipKlien } from "@/lib/ip";
import { namaSapaan } from "@/lib/pendaftaran/teks";
import { formatJam, formatTanggal } from "@/lib/publik/format";
import { skemaDaftarWebinar } from "@/lib/sertifikat/aturan";
import { daftarWebinar, GagalDaftar } from "@/lib/sertifikat/layanan";
import { FIELD_DAFTAR_WEBINAR, HONEYPOT_WEBINAR, type FieldDaftarWebinar, type HasilDaftarWebinarForm } from "./jenis";

const PESAN_GANGGUAN = "Pendaftaran belum tersimpan karena gangguan di server. Coba lagi beberapa saat lagi.";

/** N4 "Daftar webinar". `slug` diikat di halaman. */
export async function daftarWebinarAksi(slug: string, _sebelum: HasilDaftarWebinarForm, fd: FormData): Promise<HasilDaftarWebinarForm> {
  const nilai = Object.fromEntries(FIELD_DAFTAR_WEBINAR.map((k) => [k, String(fd.get(k) ?? "").slice(0, 300)])) as Record<FieldDaftarWebinar, string>;

  // Honeypot: bot mendapat jawaban berhasil tanpa apa pun disimpan atau dikirim.
  const jebakan = fd.get(HONEYPOT_WEBINAR);
  if (typeof jebakan === "string" && jebakan.trim() !== "") {
    return { status: "terdaftar", anggota: false, sapaan: namaSapaan(nilai.nama) || "kamu", email: nilai.email.trim().toLowerCase(), belumTelegram: false };
  }

  const hasil = skemaDaftarWebinar.safeParse(nilai);
  if (!hasil.success) {
    const galat: Partial<Record<FieldDaftarWebinar, string>> = {};
    for (const isu of hasil.error.issues) {
      const k = isu.path[0] as FieldDaftarWebinar;
      if (FIELD_DAFTAR_WEBINAR.includes(k) && !galat[k]) galat[k] = isu.message;
    }
    return { status: "galat", pesan: "Ada isian yang perlu diperbaiki.", galat, nilai };
  }
  const data = hasil.data;

  const ip = hashIp(await ipKlien(), "daftar-webinar");
  if (!(await pembatas("daftar-webinar", 20, 60 * 60_000).coba(ip))) {
    return { status: "galat", pesan: "Terlalu banyak pendaftaran dari jaringanmu. Coba lagi sekitar satu jam lagi.", nilai };
  }

  let r;
  try {
    r = await daftarWebinar(getDb(), { slug, isian: data });
  } catch (e) {
    if (e instanceof GagalDaftar) return { status: "galat", pesan: e.message, nilai };
    console.error("[daftar-webinar] gagal menyimpan:", e instanceof Error ? e.message : e);
    return { status: "galat", pesan: PESAN_GANGGUAN, nilai };
  }

  // Konfirmasi dikirim ulang untuk pendaftaran lama, dibatasi supaya formulir tidak dipakai membanjiri email orang lain.
  const kirim = r.status === "baru" || (await pembatas("daftar-webinar-ulang", 2, 60 * 60_000).coba(`${r.kegiatan.id}:${data.email}`));
  if (kirim) {
    const situs = getSiteUrl();
    const isi = emailKonfirmasiWebinar({
      judul: r.kegiatan.judul,
      waktu: `${formatTanggal(r.kegiatan.mulai)} · ${formatJam(r.kegiatan.mulai, r.kegiatan.selesai)}`,
      tautan: r.kegiatan.lokasiAtauTautan,
      belumTelegram: !r.sudahTelegram,
      anggota: r.anggota ? { nomor: r.anggota.nomor } : null,
      tautanKalender: `${situs}/kegiatan/${r.kegiatan.slug}/kalender`,
      tautanDaftar: `${situs}/daftar`,
    });
    after(() => kirimEmailDiam({ ke: data.email, ...isi }, "konfirmasi webinar"));
  }

  return {
    status: "terdaftar",
    anggota: !!r.anggota,
    sapaan: namaSapaan(data.nama),
    email: data.email,
    belumTelegram: !r.sudahTelegram,
  };
}

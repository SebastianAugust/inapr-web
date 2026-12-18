// Aturan murni daftar webinar, kehadiran, klaim sertifikat, dan kode verifikasi (tanpa DB, bisa diuji langsung).
import { randomInt } from "node:crypto";
import { z } from "zod";
import { skemaDataDiri } from "@/lib/pendaftaran/skema";
import type { TanggalKalender } from "@/lib/domain/tanggal";

// ---------------------------------------------------------------------------------------------------------------
// Kode acak
// ---------------------------------------------------------------------------------------------------------------

/** Base32 Crockford: tanpa I, L, O, U supaya tidak tertukar saat dibaca dari kertas. */
export const ALFABET_KODE = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
/** 10 karakter x 5 bit = 50 bit: sekitar 10^15 kemungkinan, tidak praktis ditebak satu per satu. */
export const PANJANG_KODE = 10;
export const AWALAN_SERTIFIKAT = "SERT-";

/** Kode acak kriptografis `panjang` karakter dari ALFABET_KODE. `acak` bisa diganti di tes. */
export function buatKodeAcak(panjang = PANJANG_KODE, acak: (maks: number) => number = (m) => randomInt(0, m)): string {
  let hasil = "";
  for (let i = 0; i < panjang; i++) hasil += ALFABET_KODE[acak(ALFABET_KODE.length)];
  return hasil;
}

/** "SERT-7K2M9QXA4B". */
export function buatKodeSertifikat(acak?: (maks: number) => number): string {
  return AWALAN_SERTIFIKAT + buatKodeAcak(PANJANG_KODE, acak);
}

/** Rapikan ketikan pengguna menurut Crockford: huruf besar, O jadi 0, I/L jadi 1, spasi dan tanda hubung dibuang. */
function rapikanBase32(v: string): string {
  return v
    .toUpperCase()
    .replace(/[\s-]/g, "")
    .replace(/O/g, "0")
    .replace(/[IL]/g, "1");
}

const POLA_KODE = new RegExp(`^[${ALFABET_KODE}]{${PANJANG_KODE}}$`);

/** Kode sertifikat dari masukan bebas ("sert 7k2m-9qxa4b", "7K2M9QXA4B") ke bentuk baku, atau null bila tidak sah. */
export function normalkanKodeSertifikat(masukan: unknown): string | null {
  if (typeof masukan !== "string" || masukan.length > 64) return null;
  let v = masukan.trim().toUpperCase().replace(/[\s-]/g, "");
  if (v.startsWith("SERT")) v = v.slice(4);
  v = rapikanBase32(v);
  return POLA_KODE.test(v) ? AWALAN_SERTIFIKAT + v : null;
}

/** Kode QR kartu anggota (tanpa awalan), atau null bila tidak sah. */
export function normalkanKodeKartu(masukan: unknown): string | null {
  if (typeof masukan !== "string" || masukan.length > 64) return null;
  const v = rapikanBase32(masukan.trim());
  return POLA_KODE.test(v) ? v : null;
}

// ---------------------------------------------------------------------------------------------------------------
// Keanggotaan dan klaim
// ---------------------------------------------------------------------------------------------------------------

export type DataAnggotaKlaim = {
  statusPendaftaran: "menunggu" | "disetujui" | "ditolak";
  /** "YYYY-MM-DD" atau null bila belum disetujui. */
  berlakuSampai: TanggalKalender | null;
};

/** Anggota aktif = pendaftaran disetujui dan masa berlaku belum lewat (berlaku sampai hari itu, WIB). */
export function anggotaAktif(a: DataAnggotaKlaim | null, hariIni: TanggalKalender): boolean {
  return !!a && a.statusPendaftaran === "disetujui" && !!a.berlakuSampai && a.berlakuSampai >= hariIni;
}

/**
 * Hasil klaim sertifikat (N6). Urutan pemeriksaan:
 * 1. email bukan anggota yang disetujui -> "bukan-anggota" (kartu C);
 * 2. anggota tetapi masa berlakunya lewat -> "kedaluwarsa" (hanya anggota AKTIF yang berhak);
 * 3. tidak terdaftar di kegiatan itu atau belum ditandai hadir -> "belum-hadir" (kartu B);
 * 4. sertifikat untuk pendaftaran itu sudah ada -> "sudah-terbit" (tidak dibuat kode baru);
 * 5. selain itu -> "terbit" (kartu A: kode baru dibuat).
 */
export type HasilKlaim = "bukan-anggota" | "kedaluwarsa" | "belum-hadir" | "sudah-terbit" | "terbit";

export function putuskanKlaim(a: {
  anggota: DataAnggotaKlaim | null;
  pendaftar: { hadir: boolean } | null;
  sudahTerbit: boolean;
  hariIni: TanggalKalender;
}): HasilKlaim {
  if (!a.anggota || a.anggota.statusPendaftaran !== "disetujui" || !a.anggota.berlakuSampai) return "bukan-anggota";
  if (!anggotaAktif(a.anggota, a.hariIni)) return "kedaluwarsa";
  if (!a.pendaftar?.hadir) return "belum-hadir";
  if (a.sudahTerbit) return "sudah-terbit";
  return "terbit";
}

/** Kolom SERTIFIKAT di B3. */
export type StatusSertifikatPeserta = "terbit" | "menunggu" | "tidak-berhak";

export function statusSertifikatPeserta(p: {
  punyaSertifikat: boolean;
  anggotaAktif: boolean;
  hadir: boolean;
  sertifikatAktif: boolean;
}): StatusSertifikatPeserta {
  if (p.punyaSertifikat) return "terbit";
  return p.anggotaAktif && p.hadir && p.sertifikatAktif ? "menunggu" : "tidak-berhak";
}

export const LABEL_STATUS_SERTIFIKAT: Record<StatusSertifikatPeserta, string> = {
  terbit: "Terbit",
  menunggu: "Menunggu",
  "tidak-berhak": "Tidak berhak",
};

// ---------------------------------------------------------------------------------------------------------------
// Skema formulir
// ---------------------------------------------------------------------------------------------------------------

/** N4: email, nama, institusi, no. HP (aturan sama dengan formulir anggota), sudah/belum di grup Telegram. */
export const skemaDaftarWebinar = skemaDataDiri.pick({ email: true, nama: true, institusi: true, telepon: true }).extend({
  telegram: z.enum(["sudah", "belum"], { error: "Pilih sudah atau belum." }),
});
export type IsianDaftarWebinar = z.infer<typeof skemaDaftarWebinar>;

/** N6: email + kegiatan. */
export const skemaKlaim = z.object({
  email: skemaDataDiri.shape.email,
  kegiatan: z.coerce.number({ error: "Pilih webinar." }).int("Pilih webinar.").positive("Pilih webinar."),
});

/** Nama berkas unduhan "sertifikat-<judul>.pdf" (M3), aman untuk header Content-Disposition. */
export function namaBerkasSertifikat(judul: string): string {
  const s = judul
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/, "");
  return `sertifikat-${s || "inapr"}.pdf`;
}

// Skema zod formulir pendaftaran anggota (N7, N1, N2, N8). Modul ini murni (tanpa DB/Node) supaya dipakai
// sama persis oleh komponen klien dan server action.
import { z } from "zod";
import { BATAS_UNGGAH_BYTE, formatUkuran } from "@/lib/unggah";

/** Pilihan area riset di N1 (bidang kajian P3 + "Lainnya"). Kesamaan dengan BIDANG_KAJIAN dijaga tes. */
export const AREA_RISET_DAFTAR = [
  "Visi komputer",
  "Pembelajaran mesin",
  "Biometrik",
  "Ucapan dan tulisan",
  "Citra medis",
  "Sinyal dan sensor",
  "Lainnya",
] as const;
export type AreaRisetDaftar = (typeof AREA_RISET_DAFTAR)[number];

export const PROFIL_MAKS = 300;
export const NAMA_MAKS = 150;
export const INSTITUSI_MAKS = 200;

const wajib = (label: string) => `${label} wajib diisi.`;

function teks(label: string, min: number, maks: number) {
  return z
    .string({ error: wajib(label) })
    .trim()
    .min(1, wajib(label))
    .min(min, `${label} minimal ${min} karakter.`)
    .max(maks, `${label} maksimal ${maks} karakter.`);
}

/**
 * Nomor HP Indonesia: spasi, titik, tanda hubung, dan kurung dibuang; awalan +62/62 menjadi 0.
 * Hasil yang diterima: 08 diikuti 7-12 digit (total 9-14 digit).
 */
export function normalkanTelepon(nilai: string): string {
  let v = nilai.replace(/[\s.()-]/g, "");
  if (v.startsWith("+62")) v = "0" + v.slice(3);
  else if (v.startsWith("62")) v = "0" + v.slice(2);
  return v;
}

export const skemaDataDiri = z.object({
  email: z
    .string({ error: wajib("Email") })
    .trim()
    .toLowerCase()
    .min(1, wajib("Email"))
    .max(254, "Email terlalu panjang.")
    .pipe(z.email("Format email belum benar. Contoh: nama@institusi.ac.id")),
  nama: teks("Nama lengkap", 2, NAMA_MAKS),
  institusi: teks("Asal institusi", 2, INSTITUSI_MAKS),
  telepon: z
    .string({ error: wajib("No. HP") })
    .trim()
    .min(1, wajib("No. HP"))
    .transform(normalkanTelepon)
    .pipe(z.string().regex(/^08\d{7,12}$/, "No. HP belum benar. Contoh: 081234567890")),
});

export const skemaProfil = z.object({
  areaRiset: z
    .array(z.enum(AREA_RISET_DAFTAR, { error: "Area riset tidak dikenal." }), { error: "Pilih minimal satu area riset." })
    .min(1, "Pilih minimal satu area riset.")
    .max(AREA_RISET_DAFTAR.length)
    .transform((a) => AREA_RISET_DAFTAR.filter((x) => a.includes(x))),
  profilSingkat: z
    .string()
    .trim()
    .max(PROFIL_MAKS, `Profil singkat maksimal ${PROFIL_MAKS} karakter.`)
    .optional()
    .transform((v) => v ?? ""),
});

export const skemaPersetujuan = z.object({
  setuju: z.literal(true, { error: "Centang persetujuan Kebijakan privasi untuk mengirim." }),
  tampilDiDirektori: z.boolean(),
});

/** Seluruh isian teks pendaftaran (berkas divalidasi terpisah, lihat `periksaBerkas`). */
export const skemaPendaftaran = skemaDataDiri.extend(skemaProfil.shape).extend(skemaPersetujuan.shape);
export type IsianPendaftaran = z.infer<typeof skemaPendaftaran>;
export type MasukanPendaftaran = z.input<typeof skemaPendaftaran>;

export type FieldPendaftaran = keyof IsianPendaftaran | "foto" | "bukti";
export type GalatPendaftaran = Partial<Record<FieldPendaftaran, string>>;

/** Langkah formulir tempat sebuah field berada (untuk "Ubah" dan lompat ke galat). */
export const LANGKAH_FIELD: Record<FieldPendaftaran, 1 | 2 | 3 | 4> = {
  email: 1,
  nama: 1,
  institusi: 1,
  telepon: 1,
  areaRiset: 2,
  profilSingkat: 2,
  foto: 2,
  bukti: 3,
  setuju: 4,
  tampilDiDirektori: 4,
};

const FIELD = Object.keys(LANGKAH_FIELD) as FieldPendaftaran[];
function fieldValid(k: unknown): k is FieldPendaftaran {
  return typeof k === "string" && (FIELD as string[]).includes(k);
}

/** Pesan pertama per field dari ZodError. */
export function galatPerField(error: z.ZodError): GalatPendaftaran {
  const hasil: GalatPendaftaran = {};
  for (const isu of error.issues) {
    const k = isu.path[0];
    if (fieldValid(k) && !hasil[k]) hasil[k] = isu.message;
  }
  return hasil;
}

/** Langkah paling awal yang memuat galat; null bila tidak ada. */
export function langkahGalatPertama(galat: GalatPendaftaran): 1 | 2 | 3 | 4 | null {
  const l = (Object.keys(galat) as FieldPendaftaran[]).filter((k) => galat[k]).map((k) => LANGKAH_FIELD[k]);
  return l.length ? (Math.min(...l) as 1 | 2 | 3 | 4) : null;
}

// ---------------------------------------------------------------------------------------------------------------
// Berkas
// ---------------------------------------------------------------------------------------------------------------

export type JenisBerkas = "jpg" | "png" | "pdf";
export type KonteksBerkas = "foto" | "bukti";

export const MIME_JENIS: Record<JenisBerkas, string> = { jpg: "image/jpeg", png: "image/png", pdf: "application/pdf" };
export const JENIS_DIIZINKAN: Record<KonteksBerkas, readonly JenisBerkas[]> = { foto: ["jpg", "png"], bukti: ["jpg", "png", "pdf"] };
/** Nilai atribut accept untuk <input type="file">. */
export const ACCEPT: Record<KonteksBerkas, string> = {
  foto: JENIS_DIIZINKAN.foto.map((j) => MIME_JENIS[j]).join(","),
  bukti: JENIS_DIIZINKAN.bukti.map((j) => MIME_JENIS[j]).join(","),
};

const LABEL_JENIS: Record<KonteksBerkas, string> = { foto: "JPG atau PNG", bukti: "JPG, PNG, atau PDF" };
const NAMA_KONTEKS: Record<KonteksBerkas, string> = { foto: "Foto", bukti: "Bukti pembayaran" };

/** Jenis berkas dari MIME yang dilaporkan peramban (hanya untuk pesan cepat di klien; server memakai magic bytes). */
export function jenisDariMime(mime: string): JenisBerkas | null {
  const m = mime.toLowerCase();
  if (m === "image/jpeg" || m === "image/jpg" || m === "image/pjpeg") return "jpg";
  if (m === "image/png") return "png";
  if (m === "application/pdf") return "pdf";
  return null;
}

/** Jenis berkas sebenarnya dari byte awalnya (magic bytes). */
export function jenisDariMagic(b: Uint8Array): JenisBerkas | null {
  const awal = (...xs: number[]) => xs.every((x, i) => b[i] === x);
  if (b.length >= 3 && awal(0xff, 0xd8, 0xff)) return "jpg";
  if (b.length >= 8 && awal(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "png";
  if (b.length >= 5 && awal(0x25, 0x50, 0x44, 0x46, 0x2d)) return "pdf";
  return null;
}

/**
 * Pemeriksaan satu berkas yang sama di klien dan server. `jenis` = hasil deteksi (MIME di klien, magic bytes di
 * server). Mengembalikan pesan galat ramah, atau null bila berkas boleh dipakai.
 */
export function periksaBerkas(
  berkas: { ukuran: number; jenis: JenisBerkas | null } | null,
  konteks: KonteksBerkas,
  batasByte: number = BATAS_UNGGAH_BYTE,
): string | null {
  const nama = NAMA_KONTEKS[konteks];
  if (!berkas || berkas.ukuran === 0) return konteks === "foto" ? "Pilih foto untuk kartu anggota." : "Unggah bukti pembayaran.";
  if (!berkas.jenis || !JENIS_DIIZINKAN[konteks].includes(berkas.jenis)) {
    return `Jenis berkas ${nama.toLowerCase()} tidak didukung. Gunakan ${LABEL_JENIS[konteks]}.`;
  }
  const batas = Math.min(batasByte, BATAS_UNGGAH_BYTE);
  if (berkas.ukuran > batas) return `${nama} terlalu besar (${formatUkuran(berkas.ukuran)}). Maksimal ${formatUkuran(batas)}.`;
  return null;
}

/**
 * Batas total berkas pendaftaran (foto + bukti dikirim dalam satu permintaan). Hanya berlaku bila server dibatasi
 * body-nya (Vercel: 4,5 MB per permintaan); `batasTotalByte` null = tanpa batas total. Galat ditaruh di bukti karena
 * foto sudah dikompres di peramban, jadi yang bisa diperkecil pengguna adalah bukti pembayaran.
 */
export function periksaTotalKiriman(ukuranFoto: number, ukuranBukti: number, batasTotalByte: number | null): string | null {
  if (batasTotalByte === null || ukuranFoto + ukuranBukti <= batasTotalByte) return null;
  const sisa = Math.max(batasTotalByte - ukuranFoto, 0);
  return `Foto dan bukti pembayaran bersama-sama terlalu besar (${formatUkuran(ukuranFoto + ukuranBukti)}). Maksimal ${formatUkuran(batasTotalByte)}, jadi bukti paling besar ${formatUkuran(sisa)}. Unggah tangkapan layar JPG atau PDF yang lebih kecil.`;
}

/**
 * Batas unggah efektif: pengaturan `batas_upload_mb`, tidak pernah melebihi batas keras server. `kerasByte` dari
 * `batasKerasUnggah()` (src/lib/storage) di server: 5 MB untuk driver lokal, 4 MB untuk Vercel Blob.
 */
export function batasUnggahEfektif(batasMb: number | null | undefined, kerasByte: number = BATAS_UNGGAH_BYTE): number {
  const keras = Math.min(kerasByte, BATAS_UNGGAH_BYTE);
  if (!batasMb || !Number.isFinite(batasMb) || batasMb <= 0) return keras;
  return Math.min(Math.floor(batasMb * 1024 * 1024), keras);
}

// ---------------------------------------------------------------------------------------------------------------
// Hasil server action
// ---------------------------------------------------------------------------------------------------------------

export const FIELD_HONEYPOT_DAFTAR = "situs_web";

export type HasilDaftar =
  | { status: "terkirim"; sapaan: string; email: string }
  | { status: "galat"; pesan: string; galat?: GalatPendaftaran; langkah?: 1 | 2 | 3 | 4 };

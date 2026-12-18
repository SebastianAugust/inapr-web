// Aturan murni konten admin (B6 Kegiatan, B7 Berita, B8 Publikasi): slug, status tampilan, filter, skema zod
// formulir, dan konversi tanggal+jam WIB. Tanpa DB dan tanpa Next, supaya bisa diuji dan dipakai di klien.
import { z } from "zod";
import { JENIS_KEGIATAN, JENIS_PUBLIKASI, KATEGORI_BERITA, STATUS_TERBIT } from "@/db/schema";
import type { NadaPil } from "@/components/ui/pil";
import { statusPendaftaranKegiatan, type WaktuKegiatan } from "@/lib/publik/kegiatan";
import { isiPolos } from "@/lib/publik/isi";

// ---------------------------------------------------------------------------------------------------------------
// Slug
// ---------------------------------------------------------------------------------------------------------------

/** Panjang dasar slug; sisa kolom (160) untuk akhiran "-2", "-3", ... */
export const SLUG_MAKS = 150;

/** "Webinar: Visi Komputer & AI 2027" -> "webinar-visi-komputer-ai-2027". Kosong -> cadangan. */
export function buatSlug(judul: string, cadangan = "konten"): string {
  const s = judul
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, SLUG_MAKS)
    .replace(/-+$/g, "");
  return s || cadangan;
}

/** Slug pertama yang belum terpakai: dasar, dasar-2, dasar-3, ... */
export function pilihSlugUnik(dasar: string, terpakai: ReadonlySet<string>): string {
  if (!terpakai.has(dasar)) return dasar;
  for (let n = 2; ; n++) {
    const calon = `${dasar}-${n}`;
    if (!terpakai.has(calon)) return calon;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Tanggal dan jam WIB (Asia/Jakarta, UTC+7 tanpa musim panas)
// ---------------------------------------------------------------------------------------------------------------

const SELISIH_WIB_MENIT = 7 * 60;
const POLA_TANGGAL = /^(\d{4})-(\d{2})-(\d{2})$/;
const POLA_JAM = /^([01]\d|2[0-3])[.:]([0-5]\d)$/;

/** "2027-01-14" + "10:00" (WIB) -> instan UTC. Null bila tidak valid (mis. 2027-02-30). */
export function waktuDariWib(tanggal: string, jam: string): Date | null {
  const t = POLA_TANGGAL.exec(tanggal);
  const j = POLA_JAM.exec(jam);
  if (!t || !j) return null;
  const [y, m, d] = [Number(t[1]), Number(t[2]), Number(t[3])];
  const waktu = new Date(Date.UTC(y, m - 1, d, Number(j[1]), Number(j[2])) - SELISIH_WIB_MENIT * 60_000);
  const cek = new Date(waktu.getTime() + SELISIH_WIB_MENIT * 60_000);
  if (cek.getUTCFullYear() !== y || cek.getUTCMonth() !== m - 1 || cek.getUTCDate() !== d) return null;
  return waktu;
}

/** Instan -> { tanggal: "YYYY-MM-DD", jam: "HH:MM" } menurut WIB (nilai awal input formulir). */
export function bagianWib(waktu: Date): { tanggal: string; jam: string } {
  const w = new Date(waktu.getTime() + SELISIH_WIB_MENIT * 60_000);
  const dua = (n: number) => String(n).padStart(2, "0");
  return {
    tanggal: `${w.getUTCFullYear()}-${dua(w.getUTCMonth() + 1)}-${dua(w.getUTCDate())}`,
    jam: `${dua(w.getUTCHours())}:${dua(w.getUTCMinutes())}`,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Status tampilan dan filter
// ---------------------------------------------------------------------------------------------------------------

export type StatusTerbit = (typeof STATUS_TERBIT)[number];
export type Tampil = { label: string; nada: NadaPil };

export type StatusKegiatanAdmin = "draf" | "dibuka" | "penuh" | "ditutup" | "selesai";

/** B6: Draf, atau status pendaftaran kegiatan terbit (Dibuka/Penuh/Ditutup/Selesai). */
export function statusKegiatanAdmin(k: WaktuKegiatan & { status: StatusTerbit }, pendaftar: number, sekarang: Date): StatusKegiatanAdmin {
  return k.status === "draf" ? "draf" : statusPendaftaranKegiatan(k, pendaftar, sekarang);
}

export const STATUS_KEGIATAN_TAMPIL: Record<StatusKegiatanAdmin, Tampil> = {
  dibuka: { label: "Dibuka", nada: "sukses" },
  penuh: { label: "Penuh", nada: "peringatan" },
  ditutup: { label: "Ditutup", nada: "peringatan" },
  draf: { label: "Draf", nada: "abu" },
  selesai: { label: "Selesai", nada: "abu" },
};

export const FILTER_KEGIATAN = ["semua", "dibuka", "draf", "selesai"] as const;
export type FilterKegiatan = (typeof FILTER_KEGIATAN)[number];
export const LABEL_FILTER_KEGIATAN: Record<FilterKegiatan, string> = { semua: "Semua", dibuka: "Dibuka", draf: "Draf", selesai: "Selesai" };

export type StatusBeritaAdmin = "draf" | "terjadwal" | "terbit";

/** B7: Terjadwal = diterbitkan dengan waktu terbit di masa depan (belum tampil di publik). */
export function statusBeritaAdmin(b: { status: StatusTerbit; terbitPada: Date | null }, sekarang: Date): StatusBeritaAdmin {
  if (b.status === "draf") return "draf";
  return b.terbitPada && b.terbitPada.getTime() > sekarang.getTime() ? "terjadwal" : "terbit";
}

export const STATUS_BERITA_TAMPIL: Record<StatusBeritaAdmin, Tampil> = {
  terbit: { label: "Terbit", nada: "sukses" },
  terjadwal: { label: "Terjadwal", nada: "peringatan" },
  draf: { label: "Draf", nada: "abu" },
};

export const FILTER_BERITA = ["semua", "terbit", "terjadwal", "draf"] as const;
export type FilterBerita = (typeof FILTER_BERITA)[number];
export const LABEL_FILTER_BERITA: Record<FilterBerita, string> = { semua: "Semua", terbit: "Terbit", terjadwal: "Terjadwal", draf: "Draf" };

export const STATUS_TERBIT_TAMPIL: Record<StatusTerbit, Tampil> = {
  terbit: { label: "Terbit", nada: "sukses" },
  draf: { label: "Draf", nada: "abu" },
};

export const FILTER_PUBLIKASI = ["semua", ...JENIS_PUBLIKASI] as const;
export type FilterPublikasi = (typeof FILTER_PUBLIKASI)[number];

// ---------------------------------------------------------------------------------------------------------------
// DOI
// ---------------------------------------------------------------------------------------------------------------

const POLA_DOI = /^10\.\d{4,9}\/\S+$/;

/** DOI ("10.1234/abc", "doi:10.1234/abc", "https://doi.org/10.1234/abc") atau URL -> URL yang disimpan. */
export function normalkanDoi(nilai: string): string | null {
  const v = nilai.trim().replace(/^doi:\s*/i, "");
  if (!v) return null;
  if (POLA_DOI.test(v)) return `https://doi.org/${v}`;
  if (/^https?:\/\/[^\s<>"]+$/i.test(v)) return v;
  return null;
}

/** Nilai tersimpan -> isian formulir: "https://doi.org/10.1/x" -> "10.1/x". */
export function doiUntukFormulir(tautan: string | null): string {
  if (!tautan) return "";
  return tautan.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "");
}

export function adalahDoi(tautan: string | null): boolean {
  return Boolean(tautan && /^https?:\/\/(dx\.)?doi\.org\/10\./i.test(tautan));
}

// ---------------------------------------------------------------------------------------------------------------
// Ringkasan berita
// ---------------------------------------------------------------------------------------------------------------

export const RINGKASAN_MAKS = 300;

/** Ringkasan kartu berita (G5) dari paragraf pertama isi, dipotong di batas kata. */
export function ringkasanDariIsi(isi: string, maks = RINGKASAN_MAKS): string {
  const pertama = isiPolos(isi).split("\n\n")[0]?.replace(/\s+/g, " ").trim() ?? "";
  if (pertama.length <= maks) return pertama;
  const potong = pertama.slice(0, maks - 1);
  const spasi = potong.lastIndexOf(" ");
  return `${(spasi > maks * 0.6 ? potong.slice(0, spasi) : potong).replace(/[\s.,;:]+$/, "")}…`;
}

// ---------------------------------------------------------------------------------------------------------------
// Skema formulir (server memakai ini; pesan galat Bahasa Indonesia)
// ---------------------------------------------------------------------------------------------------------------

const teks = (label: string, min: number, maks: number) =>
  z
    .string()
    .trim()
    .min(min, min <= 1 ? `${label} wajib diisi.` : `${label} minimal ${min} karakter.`)
    .max(maks, `${label} maksimal ${maks} karakter.`);

const opsional = (label: string, maks: number) =>
  z
    .string()
    .trim()
    .max(maks, `${label} maksimal ${maks} karakter.`)
    .transform((v) => v || null);

export const KUOTA_MAKS = 100_000;
export const DESKRIPSI_MAKS = 20_000;
export const ISI_BERITA_MAKS = 100_000;

export const skemaKegiatan = z
  .object({
    judul: teks("Judul", 3, 200),
    jenis: z.enum(JENIS_KEGIATAN, { error: "Pilih jenis kegiatan." }),
    tanggal: z.string().trim().min(1, "Tanggal wajib diisi."),
    jam: z.string().trim().min(1, "Jam wajib diisi."),
    lokasiAtauTautan: opsional("Tempat atau tautan", 500),
    kuota: z
      .string()
      .trim()
      .transform((v, ctx) => {
        if (!v) return null;
        const n = Number(v);
        if (!Number.isInteger(n) || n < 1 || n > KUOTA_MAKS) {
          ctx.addIssue({ code: "custom", message: `Kuota berupa angka 1 sampai ${KUOTA_MAKS.toLocaleString("id-ID")}, atau kosongkan.` });
          return z.NEVER;
        }
        return n;
      }),
    deskripsi: opsional("Deskripsi", DESKRIPSI_MAKS),
    tampilDiBeranda: z.boolean(),
    sertifikatAktif: z.boolean(),
    status: z.enum(STATUS_TERBIT),
  })
  .transform((v, ctx) => {
    const mulai = waktuDariWib(v.tanggal, v.jam);
    if (!mulai) {
      const tanggalSah = POLA_TANGGAL.test(v.tanggal) && waktuDariWib(v.tanggal, "00:00") !== null;
      ctx.addIssue({
        code: "custom",
        path: [tanggalSah ? "jam" : "tanggal"],
        message: tanggalSah ? "Jam belum benar. Contoh: 10:00." : "Tanggal belum benar.",
      });
      return z.NEVER;
    }
    return {
      judul: v.judul,
      jenis: v.jenis,
      lokasiAtauTautan: v.lokasiAtauTautan,
      kuota: v.kuota,
      deskripsi: v.deskripsi,
      tampilDiBeranda: v.tampilDiBeranda,
      sertifikatAktif: v.sertifikatAktif,
      status: v.status,
      mulai,
    };
  });

export type DataKegiatan = z.output<typeof skemaKegiatan>;

export const skemaBerita = z
  .object({
    judul: teks("Judul", 3, 200),
    kategori: z.enum(KATEGORI_BERITA, { error: "Pilih kategori." }),
    isi: z.string().trim().max(ISI_BERITA_MAKS, `Isi berita maksimal ${ISI_BERITA_MAKS.toLocaleString("id-ID")} karakter.`),
    waktuTerbit: z.enum(["sekarang", "jadwal"]),
    tanggalTerbit: z.string().trim(),
    jamTerbit: z.string().trim(),
    status: z.enum(STATUS_TERBIT),
  })
  .transform((v, ctx) => {
    if (v.status === "terbit" && !v.isi) {
      ctx.addIssue({ code: "custom", path: ["isi"], message: "Isi berita wajib diisi sebelum diterbitkan." });
      return z.NEVER;
    }
    let jadwal: Date | null = null;
    if (v.waktuTerbit === "jadwal") {
      jadwal = waktuDariWib(v.tanggalTerbit, v.jamTerbit || "00:00");
      if (!jadwal) {
        ctx.addIssue({ code: "custom", path: ["tanggalTerbit"], message: "Tanggal dan jam terbit belum benar." });
        return z.NEVER;
      }
    }
    return { judul: v.judul, kategori: v.kategori, isi: v.isi, status: v.status, jadwal };
  });

export type DataBerita = z.output<typeof skemaBerita>;

export const TAHUN_PUBLIKASI_MIN = 1950;

export function skemaPublikasi(tahunSekarang: number) {
  return z.object({
    jenis: z.enum(JENIS_PUBLIKASI, { error: "Pilih jenis publikasi." }),
    judul: teks("Judul", 3, 300),
    penulis: teks("Penulis atau editor", 1, 500).transform((v) =>
      v
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .join(", "),
    ),
    tahun: z
      .string()
      .trim()
      .regex(/^\d{4}$/, "Tahun berupa empat digit.")
      .transform(Number)
      .refine((n) => n >= TAHUN_PUBLIKASI_MIN && n <= tahunSekarang + 1, `Tahun antara ${TAHUN_PUBLIKASI_MIN} dan ${tahunSekarang + 1}.`),
    doi: z
      .string()
      .trim()
      .max(400, "DOI terlalu panjang.")
      .transform((v, ctx) => {
        if (!v) return null;
        const url = normalkanDoi(v);
        if (!url) {
          ctx.addIssue({ code: "custom", message: "DOI belum benar. Contoh: 10.1234/abcd.5678, atau tautan https://." });
          return z.NEVER;
        }
        return url;
      }),
    status: z.enum(STATUS_TERBIT),
  });
}

export type DataPublikasi = z.output<ReturnType<typeof skemaPublikasi>>;

/** Galat zod -> { field: pesan pertama }. */
export function galatPerField<K extends string>(error: z.ZodError): Partial<Record<K, string>> {
  const galat: Partial<Record<K, string>> = {};
  for (const i of error.issues) {
    const k = String(i.path[0] ?? "") as K;
    if (k && !galat[k]) galat[k] = i.message;
  }
  return galat;
}

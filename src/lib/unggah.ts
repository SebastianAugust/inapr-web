/**
 * Batas ukuran berkas unggahan di server (DESIGN-SPEC bagian 3: 5 MB per berkas).
 * Satu-satunya tempat angka ini ditulis; klien dan server sama-sama memakainya.
 */
export const BATAS_UNGGAH_BYTE = 5 * 1024 * 1024;

/**
 * Batas body permintaan fungsi serverless Vercel (4,5 MB). Berlaku untuk SELURUH permintaan, jadi formulir yang
 * mengirim beberapa berkas sekaligus (pendaftaran: foto + bukti) dibatasi totalnya, bukan hanya per berkas.
 */
export const BATAS_BODY_SERVERLESS_BYTE = 4_500_000;

/** Ruang untuk isian teks dan pembungkus multipart dalam satu permintaan serverless. */
export const CADANGAN_FORMULIR_BYTE = 200_000;

/** Batas per berkas bawaan saat STORAGE_DRIVER=blob (bisa diubah dengan UPLOAD_MAKS_MB, tidak bisa melebihi body). */
export const UPLOAD_MAKS_MB_SERVERLESS = 4;

/** Target ukuran setelah kompresi di peramban (sekitar 1 MB). */
export const TARGET_KOMPRESI_BYTE = 1024 * 1024;

const JENIS: Record<string, string> = {
  "image/jpeg": "JPG",
  "image/png": "PNG",
  "application/pdf": "PDF",
};

/** "image/jpeg,image/png" -> "JPG atau PNG"; "…,application/pdf" -> "JPG, PNG, atau PDF". */
export function labelJenis(accept: string): string {
  const label = accept
    .split(",")
    .map((s) => JENIS[s.trim()] ?? s.trim().replace(/^\./, "").toUpperCase())
    .filter((v, i, arr) => v && arr.indexOf(v) === i);
  if (label.length <= 1) return label[0] ?? "";
  if (label.length === 2) return `${label[0]} atau ${label[1]}`;
  return `${label.slice(0, -1).join(", ")}, atau ${label.at(-1)}`;
}

/** Ukuran berkas gaya Indonesia: 1258291 -> "1,2 MB". */
export function formatUkuran(byte: number): string {
  const angka = new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 });
  if (byte < 1024) return `${byte} B`;
  if (byte < 1024 * 1024) return `${angka.format(byte / 1024)} KB`;
  return `${angka.format(byte / (1024 * 1024))} MB`;
}

/** Cocokkan berkas dengan atribut accept (MIME persis, "image/*", atau ekstensi ".pdf"). */
export function jenisDiterima(berkas: { name: string; type: string }, accept: string): boolean {
  const daftar = accept.split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (daftar.length === 0) return true;
  const tipe = berkas.type.toLowerCase();
  const nama = berkas.name.toLowerCase();
  return daftar.some((a) =>
    a.startsWith(".") ? nama.endsWith(a) : a.endsWith("/*") ? tipe.startsWith(a.slice(0, -1)) : tipe === a,
  );
}

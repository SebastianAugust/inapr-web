// Teks pendaftaran yang dipakai beberapa tempat (N3, email). Placeholder [..] dibiarkan sesuai desain.

/** N3: "Pengurus akan memeriksa bukti pembayaranmu dalam [N] hari kerja." */
export const HARI_KERJA_PERIKSA = "[N]";

const GELAR_DEPAN = /^(prof|dr|drs|dra|ir|h|hj|drg|apt|ns|kh)\.?$/i;

/** Nama sapaan: kata pertama setelah gelar depan, tanpa gelar belakang. "Dr. Anindya Putri, M.Kom." -> "Anindya". */
export function namaSapaan(nama: string): string {
  const kata = nama.split(",")[0].trim().split(/\s+/).filter(Boolean);
  const inti = kata.find((k) => !GELAR_DEPAN.test(k));
  return inti ?? kata[0] ?? nama.trim();
}

/**
 * Periode biaya untuk teks ("per tahun" seperti desain). Mengikuti pengaturan lama berlaku: 12 bulan = "per tahun",
 * kelipatan 12 = "per N tahun", selain itu "per N bulan".
 */
export function periodeBiaya(bulan: number): string {
  if (bulan === 12) return "per tahun";
  if (bulan > 12 && bulan % 12 === 0) return `per ${bulan / 12} tahun`;
  return `per ${bulan} bulan`;
}

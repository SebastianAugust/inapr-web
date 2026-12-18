// Kelas tombol panel admin yang tidak ada di varian Tombol (board B2/B5/B9 memakai crimson, bukan tinta).
// Ditulis utuh (bukan menimpa kelasTombol) karena kelas Tailwind yang bertabrakan tidak bisa saling menimpa.

/** Tombol isi crimson (B2 "Setujui dan terbitkan", B5 "Tambah anggota manual"). */
export const KELAS_TOMBOL_CRIMSON =
  "inline-flex min-h-[50px] items-center justify-center rounded-full bg-crimson px-[26px] text-[1.0625rem] font-semibold whitespace-nowrap text-putih transition-colors hover:bg-crimson-tua disabled:cursor-not-allowed disabled:opacity-55";

/** Tombol garis crimson (B5/B9 "Ekspor CSV"). */
export const KELAS_TOMBOL_GARIS =
  "inline-flex min-h-[50px] items-center justify-center rounded-full border-2 border-crimson px-[24px] text-[1.0625rem] font-semibold whitespace-nowrap text-crimson transition-colors hover:bg-crimson/[0.07] disabled:cursor-not-allowed disabled:opacity-55";

/** Tombol garis merah bahaya (B2 "Tolak"). */
export const KELAS_TOMBOL_TOLAK =
  "inline-flex min-h-[50px] items-center justify-center rounded-full border-2 border-bahaya px-[24px] text-[1.0625rem] font-semibold whitespace-nowrap text-bahaya-tua transition-colors hover:bg-bahaya/[0.07] disabled:cursor-not-allowed disabled:opacity-55";

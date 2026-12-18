import Link from "next/link";
import { cn } from "@/lib/cn";
import { IkonPanahKanan, IkonPanahKiri } from "./ikon";
import type { Permukaan } from "./tombol";

/** Nomor halaman yang ditampilkan: 1 … 4 5 6 … 20 (null = elipsis). */
export function rentangHalaman(halaman: number, total: number, tetangga = 1): Array<number | null> {
  const hasil: Array<number | null> = [];
  for (let n = 1; n <= total; n++) {
    if (n === 1 || n === total || Math.abs(n - halaman) <= tetangga) hasil.push(n);
    else if (hasil.at(-1) !== null) hasil.push(null);
  }
  return hasil;
}

type PaginationProps = {
  halaman: number;
  totalHalaman: number;
  /** Path dasar, mis. "/anggota". */
  dasar: string;
  /** Parameter kueri lain yang dipertahankan (mis. pencarian). */
  kueri?: Record<string, string | undefined>;
  parameter?: string;
  permukaan?: Permukaan;
  /** "bergaris": lingkaran bergaris crimson dan panah tanpa teks (G4). Hanya untuk permukaan terang. */
  gaya?: "biasa" | "bergaris";
  className?: string;
};

export function Pagination({
  halaman,
  totalHalaman,
  dasar,
  kueri = {},
  parameter = "halaman",
  permukaan = "terang",
  gaya = "biasa",
  className,
}: PaginationProps) {
  if (totalHalaman <= 1) return null;
  const gelap = permukaan === "gelap";
  const garis = gaya === "bergaris" && !gelap;

  const href = (n: number) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(kueri)) if (v) p.set(k, v);
    if (n > 1) p.set(parameter, String(n));
    const q = p.toString();
    return q ? `${dasar}?${q}` : dasar;
  };

  const kelasDasar = cn(
    "inline-flex min-h-11 min-w-11 items-center justify-center rounded-full px-3 text-[0.9375rem] transition-colors",
    garis ? "border-2 border-crimson font-sans font-semibold" : "font-mono",
  );
  const kelasBiasa = gelap ? "text-teks-terang hover:bg-rose/15" : garis ? "text-tinta hover:bg-crimson/[0.07]" : "text-tinta hover:bg-tinta/[0.07]";
  const kelasAktif = gelap ? "bg-rose text-tinta" : garis ? "bg-crimson text-putih" : "bg-tinta text-rose-muda";
  // Warna dipilih salah satu (bukan ditimpa), karena urutan kelas Tailwind tidak menentukan pemenang.
  const kelasItem = cn(kelasDasar, kelasBiasa);
  const kelasMati = "pointer-events-none opacity-40";

  return (
    <nav aria-label="Navigasi halaman" className={cn("flex flex-wrap items-center gap-1", className)}>
      <Link
        href={href(halaman - 1)}
        aria-disabled={halaman <= 1 || undefined}
        tabIndex={halaman <= 1 ? -1 : undefined}
        className={cn(kelasItem, "gap-2 font-sans font-semibold", halaman <= 1 && kelasMati)}
      >
        <IkonPanahKiri ukuran={18} />
        <span className={garis ? "sr-only" : "sr-only sm:not-sr-only"}>Sebelumnya</span>
      </Link>
      <ul className="flex flex-wrap items-center gap-1">
        {rentangHalaman(halaman, totalHalaman).map((n, i) =>
          n === null ? (
            <li
              key={`elipsis-${i}`}
              aria-hidden="true"
              className={garis ? cn(kelasDasar, "text-tinta") : cn("px-1", gelap ? "text-teks-terang-lembut" : "text-teks-sekunder")}
            >
              …
            </li>
          ) : (
            <li key={n}>
              <Link
                href={href(n)}
                aria-current={n === halaman ? "page" : undefined}
                aria-label={`Halaman ${n}`}
                className={cn(kelasDasar, n === halaman ? kelasAktif : kelasBiasa)}
              >
                {n}
              </Link>
            </li>
          ),
        )}
      </ul>
      <Link
        href={href(halaman + 1)}
        aria-disabled={halaman >= totalHalaman || undefined}
        tabIndex={halaman >= totalHalaman ? -1 : undefined}
        className={cn(kelasItem, "gap-2 font-sans font-semibold", halaman >= totalHalaman && kelasMati)}
      >
        <span className={garis ? "sr-only" : "sr-only sm:not-sr-only"}>Berikutnya</span>
        <IkonPanahKanan ukuran={18} />
      </Link>
    </nav>
  );
}

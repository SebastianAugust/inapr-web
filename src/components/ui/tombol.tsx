import Link from "next/link";
import type { ButtonHTMLAttributes, ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";

export type VarianTombol = "utama" | "outline" | "teks" | "bahaya";
export type UkuranTombol = "sedang" | "kecil";
/** Permukaan tempat tombol diletakkan: terang (keping, kartu) atau gelap (hero, sidebar). */
export type Permukaan = "terang" | "gelap";

type OpsiGaya = { varian?: VarianTombol; ukuran?: UkuranTombol; permukaan?: Permukaan; lebarPenuh?: boolean };

const WARNA: Record<Permukaan, Record<VarianTombol, string>> = {
  terang: {
    utama: "bg-tinta text-rose-muda hover:bg-crimson-tua",
    outline: "border-2 border-tinta text-tinta hover:bg-tinta/[0.06]",
    teks: "text-crimson hover:text-crimson-tua",
    bahaya: "bg-bahaya text-putih hover:bg-bahaya-tua",
  },
  gelap: {
    utama: "bg-rose text-tinta hover:bg-rose-muda",
    outline: "border-2 border-rose text-rose-muda hover:bg-rose/10",
    teks: "text-rose hover:text-rose-muda",
    bahaya: "bg-bahaya text-putih hover:bg-bahaya-tua",
  },
};

const UKURAN: Record<UkuranTombol, string> = {
  sedang: "min-h-14 px-[30px] text-[1.0625rem]",
  kecil: "min-h-11 px-5 text-[0.9375rem]",
};

/** Kelas tombol, dipakai juga untuk tautan yang tampil sebagai tombol. */
export function kelasTombol({ varian = "utama", ukuran = "sedang", permukaan = "terang", lebarPenuh }: OpsiGaya = {}) {
  const teks = varian === "teks";
  return cn(
    "inline-flex items-center justify-center gap-2 font-semibold leading-tight whitespace-nowrap",
    // Tautan teks hanya berubah warna; tombol berbentuk naik 2px saat hover (globals.css, gerak-tombol).
    teks ? "transition-colors" : "gerak-tombol",
    "disabled:cursor-not-allowed disabled:opacity-55 aria-disabled:pointer-events-none aria-disabled:opacity-55",
    teks
      ? "min-h-11 rounded-[2px] underline decoration-2 underline-offset-[7px]"
      : cn("rounded-full", UKURAN[ukuran]),
    WARNA[permukaan][varian],
    lebarPenuh && "w-full",
  );
}

type TombolProps = ButtonHTMLAttributes<HTMLButtonElement> & OpsiGaya & { ikon?: ReactNode };

export function Tombol({ varian, ukuran, permukaan, lebarPenuh, ikon, className, type = "button", children, ...props }: TombolProps) {
  return (
    <button type={type} className={cn(kelasTombol({ varian, ukuran, permukaan, lebarPenuh }), className)} {...props}>
      {children}
      {ikon}
    </button>
  );
}

type TombolTautanProps = ComponentProps<typeof Link> & OpsiGaya & { ikon?: ReactNode };

/** Tautan dengan tampilan tombol (navigasi, bukan aksi). */
export function TombolTautan({ varian, ukuran, permukaan, lebarPenuh, ikon, className, children, ...props }: TombolTautanProps) {
  return (
    <Link className={cn(kelasTombol({ varian, ukuran, permukaan, lebarPenuh }), className)} {...props}>
      {children}
      {ikon}
    </Link>
  );
}

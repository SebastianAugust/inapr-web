import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/cn";
import s from "./puzzle.module.css";

export type PosisiTonjolan = "kiri" | "kanan" | "tengah";
export type SudutBesar = "kiri-atas" | "kanan-atas" | "kanan-bawah" | "kiri-bawah" | "tidak";
/** Nada keping 1 (paling terang) sampai 4, seperti tumpukan di N7/N8. Boleh juga warna CSS bebas. */
export type WarnaKeping = 1 | 2 | 3 | 4 | (string & {});

/** Path tonjolan dari DESIGN-SPEC (SVG 70x53). */
export const PATH_TONJOLAN =
  "M20,0L20,12C20,18 11,21 11,30C11,43 22,52 35,52C48,52 59,43 59,30C59,21 50,18 50,12L50,0Z";

function warnaCss(w: WarnaKeping): string {
  return typeof w === "number" ? `var(--color-keping-${w})` : w;
}

type PuzzlePieceProps = {
  children: ReactNode;
  warna?: WarnaKeping;
  /** Sudut yang dibulatkan besar. */
  sudut?: SudutBesar;
  /** Tonjolan di tepi bawah keping ini. */
  tonjolan?: PosisiTonjolan;
  /** Lubang di tepi atas (pasangan tonjolan keping di atasnya). Diatur otomatis oleh PuzzleStack. */
  lubang?: PosisiTonjolan;
  /** Lubang hanya tampil mulai lebar lg (keping yang di mobile berdiri sendiri karena keping atasnya disembunyikan). */
  lubangDariLg?: boolean;
  /** Padding atas-bawah lebih kecil (keping ringkasan). */
  rapat?: boolean;
  /** Keping berperan sebagai kartu: terangkat dan miring tipis saat hover (puzzle.module.css). Jangan untuk keping berisi formulir. */
  kartu?: boolean;
  sebagai?: "div" | "li" | "section" | "article";
  className?: string;
  kelasIsi?: string;
  style?: CSSProperties;
  "aria-label"?: string;
  "aria-current"?: "step" | undefined;
};

/** Satu keping. Isi bebas; lebar mengikuti wadah. */
export function PuzzlePiece({
  children,
  warna = 1,
  sudut = "tidak",
  tonjolan,
  lubang,
  lubangDariLg,
  rapat,
  kartu,
  sebagai: Tag = "div",
  className,
  kelasIsi,
  style,
  ...aria
}: PuzzlePieceProps) {
  return (
    <Tag
      className={cn(s.keping, className)}
      data-sudut={sudut}
      data-tonjolan={tonjolan}
      data-lubang={lubang}
      data-lubang-lg={(lubang && lubangDariLg) || undefined}
      data-rapat={rapat || undefined}
      data-kartu={kartu || undefined}
      data-muncul=""
      style={{ ...style, ["--keping-warna" as string]: warnaCss(warna) }}
      {...aria}
    >
      <span className={s.bayangan} aria-hidden="true" />
      <span className={s.latar} aria-hidden="true" />
      <div className={cn(s.isi, kelasIsi)}>{children}</div>
      {tonjolan && (
        <svg className={s.tonjolan} viewBox="0 -1 70 54" aria-hidden="true" focusable="false">
          <rect x="20" y="-1" width="30" height="2" />
          <path d={PATH_TONJOLAN} />
        </svg>
      )}
    </Tag>
  );
}

export type DataKeping = {
  kunci: string;
  isi: ReactNode;
  warna?: WarnaKeping;
  sudut?: SudutBesar;
  /** Tonjolan di bawah keping ini; `null` = tanpa tonjolan. Bila tidak diisi, ikut aturan tumpukan. */
  tonjolan?: PosisiTonjolan | null;
  kelasIsi?: string;
  /** Kelas tambahan pada keping (mis. `max-lg:hidden` untuk keping khusus desktop). */
  kelas?: string;
  /** Lihat PuzzlePiece `lubangDariLg`. */
  lubangDariLg?: boolean;
  rapat?: boolean;
  /** Lihat PuzzlePiece `kartu`. Bila tidak diisi, ikut `kartu` pada tumpukan. */
  kartu?: boolean;
  "aria-label"?: string;
  "aria-current"?: "step";
};

type PuzzleStackProps = {
  keping: DataKeping[];
  /** Keping mana yang bertonjolan (indeks), "semua" (kecuali terakhir), atau "tidak". */
  tonjolanDi?: "semua" | "tidak" | number[];
  /** Posisi tonjolan bawaan: tetap di satu sisi, atau bergantian kiri/kanan (N7, N8). */
  posisiTonjolan?: PosisiTonjolan | "bergantian";
  /** Sudut besar bawaan bila keping tidak menentukan sendiri. "berputar" = kiri-atas, kanan-atas, kanan-bawah, kiri-bawah. */
  sudutBawaan?: SudutBesar | "berputar";
  /** Semua keping di tumpukan berperan sebagai kartu (hover terangkat). */
  kartu?: boolean;
  sebagai?: "div" | "ol" | "ul";
  className?: string;
  "aria-label"?: string;
  /** Penanda status bagi tes dan gaya (mis. "dimuat" setelah hidrasi). */
  "data-dimuat"?: string;
};

const SUDUT_PUTAR: SudutBesar[] = ["kiri-atas", "kanan-atas", "kanan-bawah", "kiri-bawah"];

/** Tumpukan keping vertikal berjarak 14px; lubang keping bawah otomatis mengikuti tonjolan keping atas. */
export function PuzzleStack({
  keping,
  tonjolanDi = "semua",
  posisiTonjolan = "bergantian",
  sudutBawaan = "berputar",
  kartu,
  sebagai: Tag = "div",
  className,
  ...aria
}: PuzzleStackProps) {
  const posisi: Array<PosisiTonjolan | undefined> = keping.map((k, i) => {
    if (i === keping.length - 1) return undefined; // keping terakhir tidak bertonjolan
    if (k.tonjolan !== undefined) return k.tonjolan ?? undefined;
    const aktif = tonjolanDi === "semua" || (Array.isArray(tonjolanDi) && tonjolanDi.includes(i));
    if (!aktif) return undefined;
    return posisiTonjolan === "bergantian" ? (i % 2 === 0 ? "kiri" : "kanan") : posisiTonjolan;
  });
  const anak = Tag === "div" ? "div" : "li";

  return (
    <Tag className={cn(s.tumpukan, className)} {...aria}>
      {keping.map((k, i) => (
        <PuzzlePiece
          key={k.kunci}
          sebagai={anak}
          warna={k.warna ?? (((i % 4) + 1) as 1 | 2 | 3 | 4)}
          sudut={k.sudut ?? (sudutBawaan === "berputar" ? SUDUT_PUTAR[i % 4] : sudutBawaan)}
          tonjolan={posisi[i]}
          lubang={i > 0 ? posisi[i - 1] : undefined}
          lubangDariLg={k.lubangDariLg}
          className={k.kelas}
          kelasIsi={k.kelasIsi}
          rapat={k.rapat}
          kartu={k.kartu ?? kartu}
          aria-label={k["aria-label"]}
          aria-current={k["aria-current"]}
        >
          {k.isi}
        </PuzzlePiece>
      ))}
    </Tag>
  );
}

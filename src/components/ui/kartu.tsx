import type { HTMLAttributes } from "react";
import { cn } from "@/lib/cn";

export type PermukaanKartu = "putih" | "rose" | "gelap";
export type AksenKartu = "peringatan" | "sukses" | "bahaya" | "crimson";

// Radius ditulis per sudut (bukan rounded-[..] + rounded-tr-[..]) agar tidak saling bertabrakan.
const PERMUKAAN: Record<PermukaanKartu, string> = {
  putih: "bg-putih text-tinta shadow-kartu rounded-[14px]",
  rose: "bg-rose-muda text-tinta shadow-keping rounded-[14px]",
  gelap:
    "bg-crimson-tua text-teks-terang shadow-kartu-gelap rounded-tl-[14px] rounded-tr-[var(--radius-sudut-keping)] rounded-br-[14px] rounded-bl-[14px]",
};

const AKSEN: Record<AksenKartu, string> = {
  peringatan: "border-l-peringatan",
  sukses: "border-l-sukses",
  bahaya: "border-l-bahaya",
  crimson: "border-l-crimson",
};

const PADDING = { rapat: "px-7 py-4", normal: "p-6", besar: "p-8", tidak: "" } as const;

type KartuProps = HTMLAttributes<HTMLElement> & {
  /** Atur padding lewat prop ini, jangan lewat className (kelas Tailwind yang bertabrakan tidak bisa saling menimpa). */
  padding?: keyof typeof PADDING;
  permukaan?: PermukaanKartu;
  /** Garis warna di sisi kiri (daftar periksa admin, B1). */
  aksen?: AksenKartu;
  sebagai?: "div" | "article" | "section" | "li";
};

export function Kartu({ permukaan = "putih", aksen, padding = "normal", sebagai: Tag = "div", className, ...props }: KartuProps) {
  return (
    <Tag
      className={cn(
        PADDING[padding],
        PERMUKAAN[permukaan],
        aksen && cn("border-l-[6px]", AKSEN[aksen]),
        className,
      )}
      {...props}
    />
  );
}

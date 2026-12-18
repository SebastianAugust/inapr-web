import type { CSSProperties } from "react";
import { cn } from "@/lib/cn";
import { UBIN_A, UBIN_B } from "./bintang";
import s from "./starfield.module.css";

/**
 * Latar bintang (kotak, segitiga, lingkaran, tanda tambah) untuk bagian gelap.
 * Ringan: dua gambar latar SVG berulang, tanpa JavaScript. Gerak pelan dimatikan bila
 * pengguna memilih prefers-reduced-motion. Letakkan di dalam wadah `relative`.
 */
export function Starfield({ gerak = true, className }: { gerak?: boolean; className?: string }) {
  return (
    <div className={cn(s.medan, className)} aria-hidden="true">
      <div className={s.lapisan} style={{ backgroundImage: UBIN_A.gambar }} />
      <div
        className={cn(s.lapisan, gerak && s.melayang)}
        style={{ backgroundImage: UBIN_B.gambar, backgroundPosition: "137px 61px", ["--sisi" as string]: `${UBIN_B.sisi}px` } as CSSProperties}
      />
    </div>
  );
}

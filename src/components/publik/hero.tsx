// Bagian hero beranda (P3, K1). Data acara disuntikkan lewat `kartu` (slot) supaya hero tidak menunggu database.
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { PetaHero } from "@/components/peta";
import { cn } from "@/lib/cn";
import s from "./hero.module.css";

/** Kelas animasi masuk + jeda (ms). Keadaan dasar sudah terlihat; lihat hero.module.css. */
export function masuk(tundaMs = 0): { className: string; style: CSSProperties } {
  return { className: s.masuk, style: { ["--tunda" as string]: `${tundaMs}ms` } as CSSProperties };
}

const TOMBOL = "min-h-14 items-center justify-center rounded-full px-[30px] text-[1rem] leading-tight font-semibold whitespace-nowrap transition-colors lg:rounded-[2px]";

export function BagianHero({ kartu }: { kartu: ReactNode }) {
  return (
    <section aria-label="Sorotan" className="relative overflow-hidden pb-10 lg:min-h-[1250px] lg:pb-0">
      <div className="wadah relative z-10 pt-8 lg:pt-[68px]">
        <p className={cn("eyebrow text-teks-terang", masuk(0).className)} style={masuk(0).style}>
          Anggota IAPR sejak 2018
        </p>
        <h1
          className={cn(
            "mt-3 text-[length:clamp(2.25rem,11.2vw,2.75rem)] leading-[1.07] font-semibold tracking-[-0.025em] text-kertas sm:text-[4rem] lg:mt-5 lg:text-[5rem] lg:leading-[1.02]",
            masuk(80).className,
          )}
          style={masuk(80).style}
        >
          <span className="sr-only">INAPR: </span>
          <span className="block">Komunitas</span>
          <span className="block">pengenalan pola</span>
          <span className="block font-normal">Indonesia.</span>
        </h1>
        <p
          className={cn("mt-5 max-w-[520px] text-[1.0625rem] leading-[1.5] text-teks-terang lg:mt-3.5 lg:text-[1.25rem]", masuk(160).className)}
          style={masuk(160).style}
        >
          Wadah dosen, peneliti, praktisi, dan mahasiswa yang menekuni kecerdasan buatan, dengan fokus pada pengenalan pola: dari
          visi komputer sampai pembelajaran mesin.
        </p>
        <div className={cn("mt-7 flex gap-3.5", masuk(240).className)} style={masuk(240).style}>
          <Link href="/daftar" className={cn(TOMBOL, "inline-flex w-full bg-rose text-tinta hover:bg-rose-muda sm:w-auto")}>
            Daftar jadi anggota
          </Link>
          <Link
            href="/anggota"
            className={cn(TOMBOL, "hidden border-2 border-teks-terang text-teks-terang hover:bg-rose/10 sm:inline-flex")}
          >
            Lihat direktori
          </Link>
        </div>
      </div>
      <div
        className={cn("relative z-0 mt-8 px-[2%] lg:pointer-events-none lg:absolute lg:inset-x-0 lg:bottom-[58px] lg:mt-0 lg:px-0", masuk(300).className)}
        style={masuk(300).style}
      >
        <PetaHero className="lg:ml-[1.1%] lg:w-[99.6%]" />
      </div>
      <div className="relative z-10 mt-6 lg:pointer-events-none lg:absolute lg:inset-x-0 lg:top-[78px] lg:mt-0">
        <div className="wadah lg:flex lg:justify-end">
          <div className="lg:pointer-events-auto">{kartu}</div>
        </div>
      </div>
    </section>
  );
}

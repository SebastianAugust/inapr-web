import type { Metadata } from "next";
import { PuzzlePiece } from "@/components/puzzle";
import { TombolTautan } from "@/components/ui/tombol";
import { ParagrafTerkirim } from "./sapaan";

export const metadata: Metadata = { title: "Pendaftaran terkirim", robots: { index: false } };

/** Pendaftaran terkirim (N3). Tanpa peta puzzle (DESIGN-SPEC bagian 2). */
export default function HalamanTerkirim() {
  return (
    <div className="wadah flex justify-center pt-12 pb-24 lg:pt-[122px] lg:pb-[100px]">
      <PuzzlePiece sebagai="section" warna={1} sudut="kiri-atas" className="w-full max-w-[760px]" kelasIsi="lg:px-[48px]! lg:pt-[48px]! lg:pb-[44px]!">
        <p className="eyebrow text-crimson">Pendaftaran terkirim</p>
        <h1 className="mt-3 text-[2.25rem] leading-[1.08] font-semibold tracking-[-0.02em] text-tinta lg:text-[3.25rem]">
          Pendaftaranmu sudah kami terima.
        </h1>
        <ParagrafTerkirim />
        <div className="mt-8 flex flex-wrap gap-3.5">
          <TombolTautan href="/">Kembali ke beranda</TombolTautan>
          <TombolTautan href="/kegiatan?jenis=webinar" varian="outline">
            Lihat webinar berikutnya
          </TombolTautan>
        </div>
      </PuzzlePiece>
    </div>
  );
}

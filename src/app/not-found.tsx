import type { Metadata } from "next";
import { PublikShell } from "@/components/layout";
import { PuzzlePiece } from "@/components/puzzle";
import { TombolTautan } from "@/components/ui/tombol";

export const metadata: Metadata = {
  title: "Halaman tidak ditemukan",
  robots: { index: false },
};

/** 404 (G10). Sesuai spek: tanpa peta puzzle. */
export default function TidakDitemukan() {
  return (
    <PublikShell>
      <div className="wadah flex justify-center pt-12 pb-20 lg:pt-[122px] lg:pb-[130px]">
        <PuzzlePiece warna={1} sudut="kiri-atas" className="w-full max-w-[760px]" kelasIsi="text-tinta lg:p-12!">
          <p className="eyebrow text-crimson">Kesalahan 404</p>
          <p
            aria-hidden="true"
            className="mt-4 text-[6.5rem] leading-[0.82] font-semibold tracking-[-0.05em] text-crimson lg:text-raksasa"
          >
            404
          </p>
          <h1 className="mt-4 text-[2rem] leading-tight font-semibold tracking-[-0.01em] lg:text-[2.625rem]">
            Halaman ini tidak ditemukan.
          </h1>
          <p className="mt-3 text-[1.0625rem] leading-relaxed text-tinta-lembut lg:text-[1.125rem]">
            Halaman yang kamu cari mungkin sudah dipindahkan, atau alamatnya salah ketik.
          </p>
          <div className="mt-7 flex flex-wrap gap-3.5">
            <TombolTautan href="/">Kembali ke beranda</TombolTautan>
            <TombolTautan href="/kegiatan" varian="outline">
              Lihat kegiatan
            </TombolTautan>
          </div>
        </PuzzlePiece>
      </div>
    </PublikShell>
  );
}

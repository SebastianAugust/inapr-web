import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Starfield } from "@/components/starfield";

export const metadata: Metadata = { robots: { index: false, follow: false } };

/**
 * Kerangka A1/A5: latar crimson bergradien penuh layar dengan starfield, kolom kiri teks pengantar, kolom kanan kartu.
 * Peta puzzle sengaja tidak dipasang (DESIGN-SPEC: peta hanya di beranda dan formulir pendaftaran).
 */
export default function LayoutMasukAdmin({ children }: { children: ReactNode }) {
  return (
    <div className="relative isolate min-h-dvh bg-[image:var(--latar-publik)] text-teks-terang">
      <Starfield className="-z-10" />
      <main id="konten" className="mx-auto grid min-h-dvh w-full max-w-[1168px] items-center gap-10 px-5 py-12 sm:px-6 lg:grid-cols-[minmax(0,1fr)_auto] lg:gap-16 lg:py-16">
        {children}
      </main>
    </div>
  );
}

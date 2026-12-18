import type { ReactNode } from "react";

/** Kolom kiri A1/A5. */
export function PengantarAdmin({ judul, deskripsi }: { judul: ReactNode; deskripsi?: string }) {
  return (
    <div>
      <p className="eyebrow text-teks-terang">Panel pengurus INAPR</p>
      <h1 className="mt-2 max-w-[30rem] text-[2.5rem] leading-[1.05] font-semibold tracking-[-0.02em] lg:text-[3.25rem]">{judul}</h1>
      {deskripsi && <p className="mt-3 max-w-[28rem] text-[1.0625rem] leading-relaxed lg:text-[1.125rem]">{deskripsi}</p>}
    </div>
  );
}

/** Pil logo di kartu admin (A1, A5). */
export function LogoKartu() {
  return (
    <span className="inline-flex h-8 items-center rounded-[10px] border border-crimson/15 bg-putih px-3.5 text-[0.9375rem] font-semibold tracking-[0.08em] text-crimson">
      INAPR
    </span>
  );
}

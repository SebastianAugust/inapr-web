// Tata letak halaman kelola konten (B6, B7, B8, B11): daftar baris kartu di kiri, kartu formulir di kanan.
import Link from "next/link";
import type { ReactNode } from "react";
import type { NadaPil } from "@/components/ui/pil";
import { cn } from "@/lib/cn";
import { PilStatus, WARNA_AKSEN, type AksenBaris } from "./index";
import { KELAS_KARTU_B2 } from "./detail";

/** Dua kolom: daftar (lebar sisa) dan formulir (454px) di desktop; bertumpuk di layar kecil (formulir di bawah). */
export function TataLetakKelola({ daftar, samping, className }: { daftar: ReactNode; samping: ReactNode; className?: string }) {
  return (
    <div className={cn("mt-7 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_454px] lg:gap-8", className)}>
      <div className="min-w-0">{daftar}</div>
      <div className="flex min-w-0 flex-col gap-8">{samping}</div>
    </div>
  );
}

/** Kartu putih formulir kanan (B6 "Ubah kegiatan", B8 "Tambah publikasi"). */
export function KartuFormulir({ eyebrow, judul, children, id }: { eyebrow: string; judul: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section aria-labelledby={id} className={KELAS_KARTU_B2}>
      <p className="eyebrow text-crimson">{eyebrow}</p>
      <h2 id={id} className="mt-1 text-[1.625rem] leading-tight font-semibold break-words text-tinta">
        {judul}
      </h2>
      <div className="mt-5">{children}</div>
    </section>
  );
}

/**
 * Satu baris daftar konten berbentuk kartu (B6/B7/B8/B11): seluruh baris adalah tautan ke formulir ubah. Baris yang
 * sedang diubah ditandai aria-current dan garis kiri crimson tebal.
 */
export function BarisKelola({
  href,
  aktif,
  aksen,
  judul,
  meta,
  tengah,
  status,
  label,
}: {
  href: string;
  aktif: boolean;
  aksen: AksenBaris;
  judul: ReactNode;
  meta: ReactNode;
  tengah?: ReactNode;
  status: { label: string; nada: NadaPil };
  /** Awalan untuk pembaca layar, mis. "Ubah kegiatan". */
  label: string;
}) {
  return (
    <li>
      <Link
        href={href}
        scroll={false}
        aria-current={aktif ? "true" : undefined}
        className={cn(
          "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 rounded-[14px] border-l-[6px] py-3.5 pr-5 pl-[22px] text-tinta shadow-[5px_6px_0_0_rgb(74_15_32_/_0.12)] transition-colors hover:bg-rose-muda/60 sm:min-h-[73px]",
          tengah !== undefined && "sm:grid-cols-[minmax(0,1fr)_96px_96px]",
          aktif ? "bg-rose-muda" : "bg-putih",
          WARNA_AKSEN[aksen],
        )}
      >
        <span className="min-w-0">
          {/* Awalan tersembunyi (bukan aria-label) supaya nama aksesibel tetap memuat teks yang terlihat (WCAG 2.5.3). */}
          <span className="sr-only">{label}: </span>
          <span className="block truncate text-[1.0625rem] font-semibold">{judul}</span>
          <span className="block truncate text-[0.875rem] text-teks-sekunder">{meta}</span>
        </span>
        {tengah !== undefined && <span className="hidden text-center sm:block">{tengah}</span>}
        <span className="justify-self-start">
          <PilStatus status={status} />
        </span>
      </Link>
    </li>
  );
}

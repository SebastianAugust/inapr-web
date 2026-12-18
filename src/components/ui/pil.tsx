import type { ReactNode } from "react";
import { cn } from "@/lib/cn";

export type NadaPil = "peringatan" | "sukses" | "bahaya" | "netral" | "abu" | "crimson";

const NADA: Record<NadaPil, string> = {
  peringatan: "bg-peringatan-latar text-peringatan-teks",
  sukses: "bg-sukses-latar text-sukses-tua",
  bahaya: "bg-bahaya-latar text-bahaya-tua",
  netral: "bg-rose-muda text-teks-sekunder",
  /** Status pasif di panel admin (Draf, Selesai, Diundang; B6, B7, B8, B11): abu hangat seperti board. */
  abu: "bg-tinta/[0.07] text-teks-sekunder",
  crimson: "bg-crimson text-rose-muda",
};

/** Label status berbentuk pil (Menunggu, Disetujui, Ditolak, Aktif, ...). */
export function Pil({ nada = "netral", className, children }: { nada?: NadaPil; className?: string; children: ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-3 py-1 text-[0.8125rem] leading-tight font-semibold whitespace-nowrap",
        NADA[nada],
        className,
      )}
    >
      {children}
    </span>
  );
}

/** Lencana angka kecil (mis. jumlah pendaftaran di sidebar admin). */
export function Lencana({ jumlah, label }: { jumlah: number; label: string }) {
  return (
    <span
      className="inline-flex min-w-6 h-6 items-center justify-center rounded-full bg-rose-muda px-1.5 text-[0.8125rem] font-semibold text-tinta"
      aria-label={`${jumlah} ${label}`}
    >
      {jumlah}
    </span>
  );
}

/** Sinonim untuk penamaan di tugas ("Pil/Label status"). */
export const LabelStatus = Pil;

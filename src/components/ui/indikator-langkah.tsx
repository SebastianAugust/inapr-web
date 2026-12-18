import { cn } from "@/lib/cn";
import { IkonCentang } from "./ikon";

/** Angka besar "1/4" sampai "4/4" dengan keterangan mono "LANGKAH n DARI t" (N7, N2, N8, K1). */
export function IndikatorLangkah({ langkah, total = 4, className }: { langkah: number; total?: number; className?: string }) {
  return (
    <p className={cn("flex items-end gap-4 text-teks-terang", className)}>
      <span aria-hidden="true" className="text-[4.5rem] leading-[0.85] font-semibold tracking-[-0.04em] lg:text-[5rem]">
        {langkah}/{total}
      </span>
      <span className="eyebrow pb-1.5">
        Langkah {langkah} dari {total}
      </span>
    </p>
  );
}

export type StatusLangkah = "selesai" | "aktif" | "berikutnya";

/** Daftar langkah di sisi kiri formulir: centang untuk yang selesai, nomor mono untuk lainnya. */
export function DaftarLangkah({ langkah, className }: { langkah: Array<{ label: string; status: StatusLangkah }>; className?: string }) {
  return (
    <ol className={cn("flex flex-col gap-4 text-teks-terang", className)}>
      {langkah.map((l, i) => (
        <li
          key={l.label}
          aria-current={l.status === "aktif" ? "step" : undefined}
          className={cn(
            "flex items-center gap-3 text-[1.0625rem] leading-tight",
            l.status === "aktif" && "font-semibold",
            l.status === "berikutnya" && "text-teks-terang-lembut",
          )}
        >
          {l.status === "selesai" ? (
            <IkonCentang ukuran={14} strokeWidth={2.5} className="w-5 shrink-0" />
          ) : (
            <span className="w-5 shrink-0 font-mono text-[0.8125rem] font-medium">{String(i + 1).padStart(2, "0")}</span>
          )}
          <span>
            {l.label}
            {l.status === "selesai" && <span className="sr-only"> (selesai)</span>}
          </span>
        </li>
      ))}
    </ol>
  );
}

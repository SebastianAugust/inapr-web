"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { IkonSilang } from "./ikon";

type DialogProps = {
  terbuka: boolean;
  onTutup: () => void;
  judul: ReactNode;
  deskripsi?: ReactNode;
  children?: ReactNode;
  /** Tombol aksi di bagian bawah (mis. Batal + Tolak). */
  aksi?: ReactNode;
  className?: string;
};

/**
 * Dialog modal di atas <dialog> asli: fokus terkunci di dalam, Esc menutup, fokus kembali ke pemicu.
 * Klik latar belakang juga menutup.
 */
export function Dialog({ terbuka, onTutup, judul, deskripsi, children, aksi, className }: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (terbuka && !el.open) el.showModal();
    if (!terbuka && el.open) el.close();
  }, [terbuka]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={`${id}-judul`}
      aria-describedby={deskripsi ? `${id}-deskripsi` : undefined}
      onCancel={(e) => {
        e.preventDefault();
        onTutup();
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onTutup();
      }}
      className={cn(
        "m-auto w-[calc(100%-2rem)] max-w-lg overflow-visible rounded-tl-[var(--radius-sudut-keping)] rounded-tr-[20px] rounded-br-[20px] rounded-bl-[20px] bg-rose-muda p-0 text-tinta shadow-keping",
        "backdrop:bg-tinta/65",
        className,
      )}
    >
      <div className="p-7 sm:p-9">
        <div className="flex items-start justify-between gap-4">
          <h2 id={`${id}-judul`} className="text-[1.5rem] leading-tight font-semibold">
            {judul}
          </h2>
          <button
            type="button"
            onClick={onTutup}
            aria-label="Tutup"
            className="-mt-1 -mr-2 inline-flex size-11 shrink-0 items-center justify-center rounded-full text-tinta hover:bg-tinta/[0.07]"
          >
            <IkonSilang />
          </button>
        </div>
        {deskripsi && (
          <div id={`${id}-deskripsi`} className="mt-2 text-teks-sekunder">
            {deskripsi}
          </div>
        )}
        {children && <div className="mt-5">{children}</div>}
        {aksi && <div className="mt-7 flex flex-wrap gap-3">{aksi}</div>}
      </div>
    </dialog>
  );
}

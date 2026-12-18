"use client";

import { useRef, type ClipboardEvent, type KeyboardEvent } from "react";
import { cn } from "@/lib/cn";

/** Isi baru satu kotak: mengetik di atas digit lama (nilai "47" dari "4") diambil digit barunya saja; tempelan/autofill utuh dibiarkan. */
function ketikan(v: string, lama: string): string {
  if (lama && v.length === 2) return v.startsWith(lama) ? v.slice(1) : v.slice(0, 1);
  return v;
}

type KotakKodeProps = {
  /** Nilai per posisi; spasi = kotak kosong (supaya menghapus digit tengah tidak menggeser digit lain). */
  nilai: string;
  onUbah: (nilai: string) => void;
  panjang?: number;
  /** Ditandai galat (H1: "Kode salah"). */
  galat?: boolean;
  /** id elemen pesan galat/petunjuk untuk aria-describedby. */
  describedBy?: string;
  idLabel: string;
  disabled?: boolean;
};

/**
 * Kotak kode per digit (H1). Ketik maju otomatis, Backspace mundur, panah kiri/kanan berpindah, dan tempel kode
 * utuh mengisi semua kotak. Kotak pertama memakai autocomplete="one-time-code" supaya saran kode dari ponsel muncul.
 */
export function KotakKode({ nilai, onUbah, panjang = 6, galat, describedBy, idLabel, disabled }: KotakKodeProps) {
  const ref = useRef<Array<HTMLInputElement | null>>([]);
  const digit = Array.from({ length: panjang }, (_, i) => (nilai[i] ?? "").trim());
  const gabung = (d: string[]) => d.map((x) => x || " ").join("").trimEnd();

  function fokus(i: number) {
    ref.current[Math.max(0, Math.min(panjang - 1, i))]?.focus();
  }

  function isi(i: number, masukan: string) {
    const angka = masukan.replace(/\D/g, "");
    if (!angka) return;
    const baru = [...digit];
    for (let j = 0; j < angka.length && i + j < panjang; j++) baru[i + j] = angka[j];
    onUbah(gabung(baru));
    fokus(i + angka.length);
  }

  function tombol(i: number, e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Backspace") {
      e.preventDefault();
      const baru = [...digit];
      if (baru[i]) baru[i] = "";
      else if (i > 0) {
        baru[i - 1] = "";
        fokus(i - 1);
      }
      onUbah(gabung(baru));
    } else if (e.key === "ArrowLeft") {
      e.preventDefault();
      fokus(i - 1);
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      fokus(i + 1);
    }
  }

  function tempel(i: number, e: ClipboardEvent<HTMLInputElement>) {
    e.preventDefault();
    isi(i, e.clipboardData.getData("text"));
  }

  return (
    <div role="group" aria-labelledby={idLabel} aria-describedby={describedBy} className="flex gap-2.5">
      {digit.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            ref.current[i] = el;
          }}
          value={d}
          onChange={(e) => isi(i, ketikan(e.target.value, d))}
          onKeyDown={(e) => tombol(i, e)}
          onPaste={(e) => tempel(i, e)}
          onFocus={(e) => e.target.select()}
          inputMode="numeric"
          autoComplete={i === 0 ? "one-time-code" : "off"}
          pattern="[0-9]*"
          maxLength={panjang}
          disabled={disabled}
          aria-label={`Digit ${i + 1} dari ${panjang}`}
          aria-invalid={galat || undefined}
          className={cn(
            "h-[62px] w-12 rounded-t-[4px] border-0 border-b-2 bg-kertas text-center text-[2rem] leading-none font-semibold text-tinta",
            "transition-colors focus:border-crimson-tua disabled:opacity-60",
            galat ? "border-bahaya" : "border-crimson/80",
          )}
        />
      ))}
    </div>
  );
}

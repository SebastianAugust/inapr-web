"use client";

import { useEffect, useRef } from "react";

/** Lama hitung naik (ms). Setel di sini. */
const DURASI_HITUNG_MS = 400;

/**
 * Angka statistik yang menghitung naik dari 0 ketika masuk layar. Angka akhir SUDAH ada di HTML sebagai teks, jadi
 * tanpa JS, tanpa animasi, atau dengan prefers-reduced-motion yang terlihat tetap angka akhir. Hitung naik hanya
 * dimulai saat elemen terlihat; batas waktu memastikan angka akhir selalu dipasang walau requestAnimationFrame macet.
 */
export function AngkaHitung({ nilai, className }: { nilai: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current;
    const teks = el?.firstChild;
    if (!el || !teks || !/^\d+$/.test(nilai)) return;
    const akhir = Number(nilai);
    if (akhir <= 0 || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let rAF = 0;
    let batas = 0;
    const pasang = (n: string) => {
      teks.nodeValue = n;
    };
    const pengamat = new IntersectionObserver(
      (entri) => {
        if (!entri.some((e) => e.isIntersecting)) return;
        pengamat.disconnect();
        const mulai = performance.now();
        const langkah = (sekarang: number) => {
          const p = Math.min(1, (sekarang - mulai) / DURASI_HITUNG_MS);
          pasang(String(Math.round(akhir * (1 - (1 - p) ** 3))));
          if (p < 1) rAF = requestAnimationFrame(langkah);
        };
        rAF = requestAnimationFrame(langkah);
        batas = window.setTimeout(() => pasang(nilai), DURASI_HITUNG_MS + 250);
      },
      { threshold: 0.6 },
    );
    pengamat.observe(el);
    return () => {
      pengamat.disconnect();
      cancelAnimationFrame(rAF);
      window.clearTimeout(batas);
      pasang(nilai);
    };
  }, [nilai]);

  return (
    <span ref={ref} className={className}>
      {nilai}
    </span>
  );
}

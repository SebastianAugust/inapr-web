"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * Muncul saat scroll: bagian bertanda `data-muncul` naik dan memudar masuk, sekali saja, lewat IntersectionObserver.
 *
 * Konten TIDAK bergantung pada skrip ini. Server hanya menulis `data-muncul=""` (tanpa gaya apa pun), jadi tanpa JS,
 * dengan JS gagal, atau dengan prefers-reduced-motion, semuanya terlihat penuh. Setelah hidrasi:
 *  1. Pengamat pertama menunggu sebuah bagian mendekati layar (maksimal satu tinggi layar di bawah garis bawah).
 *     Bagian yang sudah terlihat dibiarkan apa adanya (tanpa kedip); hanya bagian yang masih di bawah layar diberi
 *     `data-muncul="siap"` (disembunyikan sementara). Bagian yang jauh di bawah tidak pernah disentuh.
 *  2. Pengamat kedua memberi `data-muncul="masuk"` ketika bagian itu masuk layar, lalu berhenti mengamatinya.
 * Cadangan: globals.css menampilkan bagian "siap" otomatis setelah 6 dtk; galat apa pun membuka semua bagian.
 */
export function MunculSaatGulir() {
  const jalur = usePathname();

  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let pengamatDekat: IntersectionObserver | undefined;
    let pengamatMasuk: IntersectionObserver | undefined;
    let sasaran: HTMLElement[] = [];

    // Beri waktu hidrasi selesai sebelum mengubah atribut elemen yang dikelola React.
    const penunda = window.setTimeout(() => {
      try {
        sasaran = Array.from(document.querySelectorAll<HTMLElement>('[data-muncul=""]'));
        pengamatMasuk = new IntersectionObserver(
          (entri, pengamat) => {
            for (const e of entri) {
              if (!e.isIntersecting) continue;
              (e.target as HTMLElement).dataset.muncul = "masuk";
              pengamat.unobserve(e.target);
            }
          },
          { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
        );
        pengamatDekat = new IntersectionObserver(
          (entri, pengamat) => {
            for (const e of entri) {
              if (!e.isIntersecting) continue;
              pengamat.unobserve(e.target);
              // Sudah di layar (atau tepat di tepinya): biarkan terlihat, tanpa kedip.
              if (e.boundingClientRect.top < window.innerHeight * 0.92) continue;
              (e.target as HTMLElement).dataset.muncul = "siap";
              pengamatMasuk?.observe(e.target);
            }
          },
          { rootMargin: "0px 0px 100% 0px" },
        );
        for (const el of sasaran) pengamatDekat.observe(el);
      } catch {
        for (const el of sasaran) el.dataset.muncul = "masuk";
      }
    }, 150);

    return () => {
      window.clearTimeout(penunda);
      pengamatDekat?.disconnect();
      pengamatMasuk?.disconnect();
      // Jangan tinggalkan bagian yang tersembunyi bila halaman berganti sebelum bagian itu sempat masuk layar.
      for (const el of sasaran) if (el.dataset.muncul === "siap") el.dataset.muncul = "masuk";
    };
  }, [jalur]);

  return null;
}

"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Starfield } from "@/components/starfield";
import { IkonMenu, IkonPanahKanan, IkonSilang } from "@/components/ui/ikon";
import { kelasTombol } from "@/components/ui/tombol";
import { CTA_DAFTAR, CTA_MASUK, KONTAK, NAV_PUBLIK } from "@/lib/navigasi";

/** Tombol menu dan panel navigasi layar kecil (K1, "Menu terbuka"). */
export function NavMobile() {
  const [buka, setBuka] = useState(false);
  const tombol = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!buka) return;
    const html = document.documentElement;
    const semula = html.style.overflow;
    html.style.overflow = "hidden";
    panel.current?.querySelector<HTMLElement>("a")?.focus();
    const tombolSaatIni = tombol.current;
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setBuka(false);
    };
    document.addEventListener("keydown", esc);
    return () => {
      html.style.overflow = semula;
      document.removeEventListener("keydown", esc);
      tombolSaatIni?.focus();
    };
  }, [buka]);

  // Tutup bila layar melebar ke ukuran desktop.
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 64rem)");
    const tutup = () => mq.matches && setBuka(false);
    mq.addEventListener("change", tutup);
    return () => mq.removeEventListener("change", tutup);
  }, []);

  return (
    <>
      <button
        ref={tombol}
        type="button"
        aria-expanded={buka}
        aria-controls="menu-mobile"
        aria-label={buka ? "Tutup menu" : "Buka menu"}
        onClick={() => setBuka((b) => !b)}
        className="-mr-2 inline-flex size-11 items-center justify-center rounded-full text-tinta lg:hidden"
      >
        {buka ? <IkonSilang ukuran={26} /> : <IkonMenu ukuran={26} />}
      </button>
      <div
        ref={panel}
        id="menu-mobile"
        hidden={!buka}
        className="fixed inset-x-0 top-[var(--tinggi-navigasi)] bottom-0 z-40 overflow-y-auto bg-[image:var(--latar-publik)] text-teks-terang lg:hidden"
      >
        <Starfield gerak={false} />
        <nav aria-label="Menu utama" className="relative px-4 pt-6 pb-10">
          <ul className="border-t border-rose/25">
            {NAV_PUBLIK.map((t) => (
              <li key={t.href} className="border-b border-rose/25">
                <Link
                  href={t.href}
                  onClick={() => setBuka(false)}
                  className="flex min-h-[70px] items-center justify-between text-[1.5rem] font-semibold"
                >
                  {t.label}
                  <IkonPanahKanan ukuran={20} />
                </Link>
              </li>
            ))}
          </ul>
          <div className="mt-7 flex flex-col gap-3">
            <Link href={CTA_DAFTAR.href} onClick={() => setBuka(false)} className={kelasTombol({ permukaan: "gelap", lebarPenuh: true })}>
              {CTA_DAFTAR.label}
            </Link>
            <Link
              href={CTA_MASUK.href}
              onClick={() => setBuka(false)}
              className={kelasTombol({ varian: "outline", permukaan: "gelap", lebarPenuh: true })}
            >
              {CTA_MASUK.label}
            </Link>
          </div>
          <p className="mt-10 text-[0.9375rem] leading-relaxed text-teks-terang-lembut">
            {KONTAK.email}
            <br />
            {KONTAK.telepon}
          </p>
        </nav>
      </div>
    </>
  );
}

import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { MunculSaatGulir } from "@/components/gerak";
import { Starfield } from "@/components/starfield";
import { cn } from "@/lib/cn";
import { CTA_DAFTAR, DESKRIPSI_ORGANISASI, FOOTER_KOLOM, HAK_CIPTA, KONTAK, NAV_PUBLIK } from "@/lib/navigasi";
import { Logo } from "./logo";
import { NavMobile } from "./nav-mobile";

function NavAtas() {
  return (
    <header className="relative z-30 bg-putih-dingin text-tinta">
      <div className="wadah flex h-[var(--tinggi-navigasi)] items-center justify-between gap-6 lg:grid lg:grid-cols-[1fr_auto_1fr]">
        <Logo />
        <nav aria-label="Menu utama" className="hidden lg:block">
          <ul className="flex items-center gap-7">
            {NAV_PUBLIK.map((t) => (
              <li key={t.href}>
                <Link href={t.href} className="garis-nav text-[0.9375rem] font-semibold transition-colors hover:text-crimson">
                  {t.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex justify-end">
          <Link
            href={CTA_DAFTAR.href}
            className="hidden h-11 items-center rounded-[2px] bg-rose px-[22px] text-[0.9375rem] font-semibold text-tinta gerak-tombol hover:bg-rose-pucat lg:inline-flex"
          >
            {CTA_DAFTAR.label}
          </Link>
          <NavMobile />
        </div>
      </div>
    </header>
  );
}

function Footer() {
  return (
    <footer className="relative bg-tinta/25 text-teks-terang">
      <div className="wadah pt-14 pb-6 lg:pt-16">
        <div className="grid gap-10 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_repeat(3,minmax(0,14rem))] lg:gap-x-20">
          <div className="sm:col-span-2 lg:col-span-1">
            <Logo kotak />
            <p className="mt-4 max-w-[22rem] text-[0.9375rem] leading-relaxed text-teks-terang-lembut">{DESKRIPSI_ORGANISASI}</p>
          </div>
          {FOOTER_KOLOM.map((k) => (
            <nav key={k.judul} aria-label={k.judul}>
              <h2 className="eyebrow text-teks-terang-lembut">{k.judul}</h2>
              {/* Di layar sentuh (< lg) tiap tautan setinggi 44px; di desktop jarak mengikuti board. */}
              <ul className="mt-1.5 flex flex-col lg:mt-3 lg:gap-1.5">
                {k.tautan.map((t) => (
                  <li key={t.href}>
                    <Link href={t.href} className="inline-flex min-h-11 items-center text-[0.9375rem] hover:underline lg:min-h-0">
                      {t.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
          <div>
            <h2 className="eyebrow text-teks-terang-lembut">Kontak</h2>
            <address className="mt-3 flex flex-col gap-1.5 text-[0.9375rem] not-italic">
              <span>{KONTAK.email}</span>
              <span>{KONTAK.telepon}</span>
              <span>{KONTAK.alamat}</span>
            </address>
          </div>
        </div>
        <p className="mt-10 border-t border-rose/25 pt-5 font-mono text-[0.8125rem] text-teks-terang-lembut">{HAK_CIPTA}</p>
      </div>
    </footer>
  );
}

/**
 * Kerangka halaman publik (P3, G10): navigasi atas terang, isi di atas latar crimson bergradien
 * dengan starfield, footer gelap. Di bawah 1024px navigasi berganti tombol menu (K1).
 */
export function PublikShell({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#konten"
        className="sr-only z-50 rounded-full bg-tinta px-5 py-3 font-semibold text-rose-muda focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Lewati ke konten
      </a>
      <NavAtas />
      {/* usePathname di rute dinamis wajib di dalam Suspense (Next 16, blocking-prerender-client-hook). */}
      <Suspense fallback={null}>
        <MunculSaatGulir />
      </Suspense>
      <div className="relative isolate flex flex-1 flex-col bg-[image:var(--latar-publik)] text-teks-terang">
        <Starfield className="-z-10" />
        <main id="konten" className={cn("flex-1", className)}>
          {children}
        </main>
        <Footer />
      </div>
    </div>
  );
}

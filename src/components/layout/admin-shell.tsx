import Link from "next/link";
import type { ReactNode } from "react";
import { Lencana } from "@/components/ui/pil";
import { cn } from "@/lib/cn";
import { NAV_ADMIN, type AdminNavId, type PeranAdmin } from "@/lib/navigasi";
import { AdminSidebar } from "./admin-sidebar";

type AdminShellProps = {
  /** Item menu yang sedang dibuka. */
  aktif: AdminNavId;
  pengguna: { nama: string; peran: PeranAdmin };
  /** Jumlah pendaftaran menunggu (lencana di menu). */
  jumlahMenunggu?: number;
  /** Tombol keluar (formulir Server Action) di bawah identitas pengguna. */
  aksiKeluar?: ReactNode;
  children: ReactNode;
};

const LOGO = (
  <Link
    href="/admin"
    aria-label="INAPR, ringkasan admin"
    className="sentuh inline-flex h-8 items-center rounded-[10px] bg-putih px-3.5 text-[0.9375rem] font-semibold tracking-[0.08em] text-crimson lg:h-[32px]"
  >
    INAPR
  </Link>
);

/** Keping puzzle samar besar di kanan atas area isi (B1, B2, B5, B9). Dekorasi saja. */
function KepingLatar() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 -60 420 460"
      className="pointer-events-none absolute -top-16 -right-16 -z-10 hidden h-[460px] w-[420px] rotate-[-8deg] text-putih opacity-50 lg:block"
    >
      <path
        fill="currentColor"
        d="M70 40a40 40 0 0 1 40-40h120a52 52 0 1 0 100 0h50a40 40 0 0 1 40 40v320a40 40 0 0 1-40 40H110a40 40 0 0 1-40-40v-110a56 56 0 1 1 0-100z"
      />
    </svg>
  );
}

/**
 * Kerangka panel admin (B1): sidebar crimson bergradien dengan menu, lencana pendaftaran, dan
 * identitas pengguna di bawah. Menu Pengguna dan Pengaturan hanya untuk superadmin.
 * Komponen ini hanya tampilan; pemeriksaan sesi dan peran tetap wajib di server.
 */
export function AdminShell({ aktif, pengguna, jumlahMenunggu, aksiKeluar, children }: AdminShellProps) {
  const menu = NAV_ADMIN.filter((m) => !m.hanyaSuperadmin || pengguna.peran === "superadmin");
  return (
    <div className="min-h-dvh bg-admin-latar text-tinta lg:grid lg:grid-cols-[280px_minmax(0,1fr)]">
      <AdminSidebar logo={LOGO}>
        <nav aria-label="Menu admin" className="mt-6 flex-1">
          <ul className="flex flex-col gap-[3px]">
            {menu.map((m) => {
              const ini = m.id === aktif;
              return (
                <li key={m.id}>
                  <Link
                    href={m.href}
                    aria-current={ini ? "page" : undefined}
                    className={cn(
                      "flex h-[46px] items-center justify-between rounded-l-full pr-[18px] pl-[18px] text-[1.0625rem] font-medium transition-colors",
                      ini ? "bg-kertas text-tinta" : "text-teks-terang hover:bg-putih/10",
                    )}
                  >
                    {m.label}
                    {m.id === "pendaftaran" && jumlahMenunggu ? <Lencana jumlah={jumlahMenunggu} label="menunggu diperiksa" /> : null}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className="mt-8 mr-[18px] border-t border-rose/30 pt-5">
          <p className="text-[0.9375rem] font-semibold">{pengguna.nama}</p>
          <p className="font-mono text-[0.8125rem] text-teks-terang-lembut">{pengguna.peran}</p>
          {aksiKeluar && <div className="mt-3">{aksiKeluar}</div>}
        </div>
      </AdminSidebar>
      <main id="konten" className="relative isolate min-w-0 overflow-x-clip px-4 py-8 lg:px-[46px] lg:py-9">
        <KepingLatar />
        {children}
      </main>
    </div>
  );
}

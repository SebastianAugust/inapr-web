"use client";

import { useEffect, useState, type ReactNode } from "react";
import { IkonMenu, IkonSilang } from "@/components/ui/ikon";
import { cn } from "@/lib/cn";

/** Bungkus sidebar admin: selalu tampil di desktop, laci dengan tombol menu di layar kecil. */
export function AdminSidebar({ logo, children }: { logo: ReactNode; children: ReactNode }) {
  const [buka, setBuka] = useState(false);

  useEffect(() => {
    if (!buka) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setBuka(false);
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [buka]);

  return (
    <>
      <div className="sticky top-0 z-30 flex h-16 items-center justify-between bg-crimson-tua px-4 lg:hidden">
        {logo}
        <button
          type="button"
          aria-expanded={buka}
          aria-controls="sidebar-admin"
          aria-label={buka ? "Tutup menu" : "Buka menu"}
          onClick={() => setBuka((b) => !b)}
          className="inline-flex size-11 items-center justify-center rounded-full text-rose-muda"
        >
          {buka ? <IkonSilang ukuran={24} /> : <IkonMenu ukuran={24} />}
        </button>
      </div>
      <aside
        id="sidebar-admin"
        className={cn(
          "bg-[image:var(--latar-admin-samping)] text-teks-terang",
          "fixed inset-x-0 top-16 bottom-0 z-20 overflow-y-auto lg:sticky lg:top-0 lg:block lg:h-dvh",
          buka ? "block" : "hidden",
        )}
        onClick={(e) => {
          if ((e.target as HTMLElement).closest("a")) setBuka(false);
        }}
      >
        <div className="flex min-h-full flex-col py-6 pl-[18px] lg:py-6">
          <div className="hidden lg:block">{logo}</div>
          {children}
        </div>
      </aside>
    </>
  );
}

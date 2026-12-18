import type { ReactNode } from "react";
import { PublikShell } from "./publik-shell";

type AnggotaShellProps = {
  /** Judul besar, mis. "Halo, Anindya." */
  judul: ReactNode;
  /** Label mono di atas judul. */
  eyebrow?: string;
  /** Baris di bawah judul (mis. "Anggota sejak ...  Keluar"). */
  keterangan?: ReactNode;
  children: ReactNode;
};

/** Kerangka area anggota (H2): navigasi dan footer publik, kepala halaman anggota, lalu isi. */
export function AnggotaShell({ judul, eyebrow = "Halaman anggota", keterangan, children }: AnggotaShellProps) {
  return (
    <PublikShell>
      <div className="wadah pt-12 pb-20 lg:pt-16 lg:pb-24">
        <header>
          <p className="eyebrow">{eyebrow}</p>
          <h1 className="mt-3 text-[2.75rem] leading-[1.05] font-semibold tracking-[-0.02em] lg:text-tampilan">{judul}</h1>
          {keterangan && <div className="mt-4 text-[1.0625rem] lg:text-[1.1875rem]">{keterangan}</div>}
        </header>
        <div className="mt-10">{children}</div>
      </div>
    </PublikShell>
  );
}

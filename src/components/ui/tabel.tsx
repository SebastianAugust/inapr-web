import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import type { Permukaan } from "./tombol";

export type Kolom<T> = {
  kunci: string;
  judul: string;
  sel: (baris: T) => ReactNode;
  rata?: "kiri" | "kanan";
  /** Isi sel memakai font mono (nomor anggota, tanggal). */
  mono?: boolean;
  /** Sembunyikan kolom di layar kecil. */
  sembunyiMobile?: boolean;
};

type TabelProps<T> = {
  kolom: Array<Kolom<T>>;
  baris: T[];
  kunciBaris: (baris: T) => string;
  /** Judul tabel untuk pembaca layar. */
  keterangan: string;
  tampilkanKeterangan?: boolean;
  permukaan?: Permukaan;
  kosong?: ReactNode;
  className?: string;
};

/** Tabel data (direktori anggota P3, daftar admin). Bergulir mendatar bila sempit. */
export function Tabel<T>({
  kolom,
  baris,
  kunciBaris,
  keterangan,
  tampilkanKeterangan = false,
  permukaan = "terang",
  kosong = "Belum ada data.",
  className,
}: TabelProps<T>) {
  const gelap = permukaan === "gelap";
  return (
    // Wadah gulir diberi nama dan bisa difokus supaya pengguna keyboard bisa menggulir tabel lebar (axe scrollable-region-focusable).
    <div role="region" aria-label={keterangan} tabIndex={0} className={cn("gulir-x w-full", className)}>
      <table className={cn("w-full border-collapse text-left", gelap ? "text-teks-terang" : "text-tinta")}>
        <caption className={tampilkanKeterangan ? "mb-3 text-left text-[1.25rem] font-semibold" : "sr-only"}>{keterangan}</caption>
        <thead>
          <tr className={cn("border-b-2", gelap ? "border-rose/60" : "border-tinta/70")}>
            {kolom.map((k) => (
              <th
                key={k.kunci}
                scope="col"
                className={cn(
                  "eyebrow py-2.5 pr-4 font-normal last:pr-0 !text-[0.75rem]",
                  gelap ? "text-teks-terang-lembut" : "text-teks-sekunder",
                  k.rata === "kanan" && "text-right",
                  k.sembunyiMobile && "hidden md:table-cell",
                )}
              >
                {k.judul}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {baris.length === 0 ? (
            <tr>
              <td colSpan={kolom.length} className={cn("py-6 text-center", gelap ? "text-teks-terang-lembut" : "text-teks-sekunder")}>
                {kosong}
              </td>
            </tr>
          ) : (
            baris.map((b) => (
              <tr key={kunciBaris(b)} className={cn("border-b", gelap ? "border-rose/25" : "border-tinta/15")}>
                {kolom.map((k) => (
                  <td
                    key={k.kunci}
                    className={cn(
                      "py-3 pr-4 align-top text-[0.9375rem] last:pr-0",
                      k.mono && "font-mono text-[0.875rem]",
                      k.rata === "kanan" && "text-right",
                      k.sembunyiMobile && "hidden md:table-cell",
                    )}
                  >
                    {k.sel(b)}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

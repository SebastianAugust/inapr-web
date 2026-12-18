// Komponen tampilan panel admin (B1, B5, B9): baris statistik, pil filter, kotak cari, tabel berbaris kartu,
// dan kepala kolom yang bisa diurutkan. Semua komponen server tanpa state; filter dan pencarian lewat URL (GET).
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { Pil, type NadaPil } from "@/components/ui/pil";
import { IkonPanahKanan } from "@/components/ui/ikon";
import { cn } from "@/lib/cn";

export type ItemStatistik = { label: string; nilai: ReactNode; keterangan?: ReactNode };

/** Empat angka besar di bawah judul (B1, B5, B9). */
export function Statistik({ item, className }: { item: ItemStatistik[]; className?: string }) {
  return (
    <dl className={cn("grid grid-cols-2 gap-x-6 gap-y-6 lg:grid-cols-4", className)}>
      {item.map((s) => (
        <div key={s.label} className="min-w-0">
          <dt className="eyebrow text-crimson">{s.label}</dt>
          <dd className="mt-1">
            <span
              className={cn(
                "block leading-[1.05] font-bold tracking-[-0.03em] text-tinta",
                // Nilai panjang (mis. "Rp1.500.000") diperkecil supaya tidak menimpa kolom sebelahnya.
                typeof s.nilai === "string" && s.nilai.length > 6 ? "py-2 text-[1.75rem] whitespace-nowrap lg:py-[13px] lg:text-[2.25rem]" : "text-[3rem] lg:text-[4rem]",
              )}
            >
              {s.nilai}
            </span>
            {s.keterangan !== undefined && <span className="mt-1 block text-[0.875rem] text-teks-sekunder">{s.keterangan}</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** Pil filter berupa tautan (B5 Semua/Aktif/..., B9 Semua/Pendaftaran baru/...). */
export function FilterPil<T extends string>({
  label,
  pilihan,
  aktif,
  href,
}: {
  label: string;
  pilihan: ReadonlyArray<{ nilai: T; label: string; jumlah?: number }>;
  aktif: T;
  href: (nilai: T) => string;
}) {
  return (
    <nav aria-label={label}>
      <ul className="flex flex-wrap gap-2.5">
        {pilihan.map((p) => {
          const ini = p.nilai === aktif;
          return (
            <li key={p.nilai}>
              <Link
                href={href(p.nilai)}
                aria-current={ini ? "page" : undefined}
                className={cn(
                  "inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-[0.9375rem] font-semibold transition-colors",
                  ini ? "bg-crimson text-putih" : "bg-tinta/[0.07] text-tinta-lembut hover:bg-tinta/[0.12]",
                )}
              >
                {p.label}
                {p.jumlah !== undefined && <span className="font-mono text-[0.8125rem]">{p.jumlah}</span>}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Kotak cari (B5). Formulir GET: parameter lain yang perlu dipertahankan dikirim sebagai input tersembunyi. */
export function KotakCari({
  action,
  nilai,
  placeholder,
  label,
  tersembunyi = {},
}: {
  action: string;
  nilai?: string;
  placeholder: string;
  label: string;
  tersembunyi?: Record<string, string | undefined>;
}) {
  return (
    <form action={action} method="get" role="search" className="relative">
      <label htmlFor="cari-admin" className="sr-only">
        {label}
      </label>
      <input
        id="cari-admin"
        type="search"
        name="q"
        defaultValue={nilai}
        placeholder={placeholder}
        maxLength={100}
        className="block h-[50px] w-full rounded-full border-2 border-rose-pucat bg-putih px-5 pr-24 text-[1.0625rem] text-tinta focus:border-crimson"
      />
      {Object.entries(tersembunyi).map(([k, v]) => (v ? <input key={k} type="hidden" name={k} value={v} /> : null))}
      <button
        type="submit"
        className="absolute top-1/2 right-1 inline-flex min-h-11 -translate-y-1/2 items-center rounded-full px-4 text-[0.875rem] font-semibold text-crimson hover:bg-crimson/[0.07]"
      >
        Cari
      </button>
    </form>
  );
}

export type KolomKartu<T> = {
  kunci: string;
  /** Isi kepala kolom (teks, atau KepalaUrut). */
  judul: ReactNode;
  sel: (baris: T) => ReactNode;
  /** Lebar kolom CSS grid, mis. "minmax(0,1fr)" atau "130px". */
  lebar: string;
  rata?: "kiri" | "kanan";
  mono?: boolean;
  /** Sembunyikan di layar kecil (tampilan kartu bertumpuk). */
  sembunyiMobile?: boolean;
};

export type AksenBaris = "peringatan" | "sukses" | "bahaya" | "crimson" | "netral";

export const WARNA_AKSEN: Record<AksenBaris, string> = {
  peringatan: "border-l-peringatan",
  sukses: "border-l-sukses",
  bahaya: "border-l-bahaya",
  crimson: "border-l-crimson",
  netral: "border-l-tinta/25",
};

/**
 * Tabel B5/B9: kepala kolom mono di atas, tiap baris kartu putih dengan garis warna status di kiri. Tetap tabel
 * semantik (role table/row/cell) supaya pembaca layar membaca kolomnya; tata letak memakai CSS grid.
 */
export function TabelKartu<T>({
  kolom,
  baris,
  kunciBaris,
  aksen,
  keterangan,
  kosong,
  rapat = false,
}: {
  kolom: Array<KolomKartu<T>>;
  baris: T[];
  kunciBaris: (b: T) => string;
  aksen: (b: T) => AksenBaris;
  keterangan: string;
  kosong: ReactNode;
  /** Baris rendah (B10: 52px) untuk daftar panjang satu baris teks. */
  rapat?: boolean;
}) {
  const template = { "--kolom": kolom.map((k) => k.lebar).join(" ") } as CSSProperties;
  const kelasGrid = "lg:grid lg:grid-cols-[var(--kolom)] lg:items-center lg:gap-x-5";
  return (
    <div role="table" aria-label={keterangan} style={template}>
      <div role="rowgroup" className="hidden lg:block">
        <div role="row" className={cn(kelasGrid, "px-[28px] pb-2.5")}>
          {kolom.map((k) => (
            <div
              key={k.kunci}
              role="columnheader"
              className={cn("eyebrow text-[0.8125rem] text-teks-sekunder", k.rata === "kanan" && "text-right")}
            >
              {k.judul}
            </div>
          ))}
        </div>
      </div>
      <div role="rowgroup" className="flex flex-col gap-3">
        {baris.length === 0 ? (
          <div role="row" className="rounded-[14px] bg-putih px-7 py-8 text-center text-teks-sekunder shadow-kartu">
            <div role="cell">{kosong}</div>
          </div>
        ) : (
          baris.map((b) => (
            <div
              key={kunciBaris(b)}
              role="row"
              className={cn(
                kelasGrid,
                "grid grid-cols-1 gap-1 rounded-[14px] border-l-[6px] bg-putih py-4 pr-5 pl-[22px] text-tinta shadow-[5px_6px_0_0_rgb(74_15_32_/_0.12)]",
                rapat ? "lg:min-h-[52px] lg:py-2" : "lg:min-h-[73px] lg:py-3",
                WARNA_AKSEN[aksen(b)],
              )}
            >
              {kolom.map((k) => (
                <div
                  key={k.kunci}
                  role="cell"
                  className={cn(
                    "min-w-0 text-[0.9375rem]",
                    k.mono && "font-mono text-[0.875rem]",
                    k.rata === "kanan" && "lg:text-right",
                    k.sembunyiMobile && "hidden lg:block",
                  )}
                >
                  {k.sel(b)}
                </div>
              ))}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

/** Kepala kolom yang bisa diurutkan (tautan GET). */
export function KepalaUrut({ label, href, aktif, arah }: { label: string; href: string; aktif: boolean; arah: "naik" | "turun" }) {
  return (
    <Link
      href={href}
      className="inline-flex items-center gap-1 underline-offset-4 hover:text-crimson hover:underline"
      aria-label={`${label}, urutkan${aktif ? (arah === "naik" ? ", sekarang naik" : ", sekarang turun") : ""}`}
    >
      {label}
      {aktif && <span aria-hidden="true">{arah === "naik" ? "↑" : "↓"}</span>}
    </Link>
  );
}

/** Nama tebal + baris kedua kecil (B1/B5/B9 kolom anggota/pembayar). */
export function NamaDua({ nama, bawah }: { nama: ReactNode; bawah: ReactNode }) {
  return (
    <>
      <span className="block truncate text-[1.0625rem] font-semibold">{nama}</span>
      <span className="block truncate text-[0.9375rem] text-teks-sekunder">{bawah}</span>
    </>
  );
}

/** Tautan aksi baris: "Periksa →", "Lihat →", "Lihat bukti". */
export function TautanAksi({ href, children, label }: { href: string; children: ReactNode; label?: string }) {
  return (
    <Link href={href} aria-label={label} className="inline-flex min-h-11 items-center gap-1.5 text-[1.0625rem] font-semibold text-crimson hover:text-crimson-tua">
      {children}
    </Link>
  );
}

export function PanahKanan() {
  return <IkonPanahKanan ukuran={16} />;
}

export function PilStatus({ status }: { status: { label: string; nada: NadaPil } }) {
  return <Pil nada={status.nada}>{status.label}</Pil>;
}

/** Remah roti kecil di atas eyebrow (B2 "Pendaftaran / Anindya Putri"). */
export function RemahRoti({ item }: { item: Array<{ label: string; href?: string }> }) {
  return (
    <nav aria-label="Remah roti" className="mb-3 text-[0.9375rem] text-teks-sekunder">
      <ol className="flex flex-wrap items-center gap-1.5">
        {item.map((x, i) => (
          <li key={`${x.label}-${i}`} className="flex items-center gap-1.5">
            {i > 0 && <span aria-hidden="true">/</span>}
            {x.href ? (
              <Link href={x.href} className="sentuh underline-offset-4 hover:text-crimson hover:underline">
                {x.label}
              </Link>
            ) : (
              <span aria-current="page">{x.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

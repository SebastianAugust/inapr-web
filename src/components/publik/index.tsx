// Potongan antarmuka yang dipakai bersama oleh halaman publik (G1 sampai G9, P3).
import Image from "next/image";
import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/cn";
import { jenisTautan, urlMedia } from "@/lib/publik/tautan";

/** Kepala halaman publik: eyebrow mono, judul besar, deskripsi (G1-G8). */
export function KepalaHalaman({
  eyebrow,
  judul,
  deskripsi,
  children,
  className,
}: {
  eyebrow: string;
  judul: string;
  deskripsi?: ReactNode;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("pt-10 lg:pt-[56px]", className)}>
      <p className="eyebrow text-teks-terang">{eyebrow}</p>
      <h1 className="mt-2 text-[2.5rem] leading-[1.08] font-semibold tracking-[-0.02em] text-teks-terang lg:text-[3.5rem]">{judul}</h1>
      {deskripsi && <p className="mt-2.5 max-w-[37rem] text-[1.0625rem] leading-relaxed text-teks-terang lg:text-[1.125rem]">{deskripsi}</p>}
      {children}
    </header>
  );
}

/** Jarak bawah halaman sebelum footer. */
export const KELAS_HALAMAN = "wadah pb-16 lg:pb-[100px]";

type PermukaanChip = "gelap" | "terang";

const CHIP: Record<PermukaanChip, { aktif: string; biasa: string }> = {
  // G2, G5, G8: di atas latar crimson.
  gelap: { aktif: "bg-crimson text-rose-muda", biasa: "bg-rose/70 text-tinta hover:bg-rose/85" },
  // G4, G6, G7: di dalam keping terang.
  terang: { aktif: "border-crimson bg-crimson text-putih", biasa: "border-crimson text-tinta hover:bg-crimson/[0.07]" },
};

export function kelasChip(permukaan: PermukaanChip, aktif: boolean): string {
  return cn(
    "inline-flex min-h-11 items-center rounded-full px-5 text-[0.9375rem] leading-tight font-semibold whitespace-nowrap transition-colors",
    permukaan === "terang" && "border-2",
    aktif ? CHIP[permukaan].aktif : CHIP[permukaan].biasa,
  );
}

/** Pil penyaring berupa tautan (filter lewat URL, tanpa JavaScript). */
export function ChipTautan({
  href,
  aktif,
  permukaan = "gelap",
  children,
}: {
  href: string;
  aktif: boolean;
  permukaan?: PermukaanChip;
  children: ReactNode;
}) {
  return (
    <Link href={href} aria-current={aktif ? "page" : undefined} className={kelasChip(permukaan, aktif)} scroll={false}>
      {children}
    </Link>
  );
}

/** Remah roti (G3, G9). */
export function Remah({ jejak }: { jejak: Array<{ label: string; href?: string }> }) {
  return (
    <nav aria-label="Remah roti" className="pt-10 text-[0.875rem] text-teks-terang lg:pt-[52px]">
      <ol className="flex flex-wrap items-center gap-x-1.5">
        {jejak.map((j, i) => (
          <li key={`${j.label}-${i}`} className="flex items-center gap-x-1.5">
            {i > 0 && <span aria-hidden="true">/</span>}
            {j.href ? (
              <Link href={j.href} className="sentuh hover:underline">
                {j.label}
              </Link>
            ) : (
              <span aria-current="page">{j.label}</span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** Tautan teks tebal dengan panah (Semua berita →). */
export function TautanPanah({
  href,
  children,
  arah = "kanan",
  className,
  ...props
}: ComponentProps<typeof Link> & { arah?: "kanan" | "kiri" }) {
  return (
    <Link href={href} className={cn("sentuh inline-flex items-center gap-1.5 font-semibold hover:underline", className)} {...props}>
      {arah === "kiri" && <span aria-hidden="true">←</span>}
      {children}
      {arah === "kanan" && <span aria-hidden="true">→</span>}
    </Link>
  );
}

/** Gaya tautan bergaris bawah tebal di dalam keping (Baca, Detail dan daftar, Unduh PDF). */
export const KELAS_TAUTAN_GARIS =
  "sentuh inline-block border-b-2 border-current pb-0.5 font-semibold leading-tight hover:border-transparent";

/**
 * Tautan dari nilai database: URL dibuka di tab baru, berkas publik lewat /media, placeholder desain
 * ("[Tautan DOI]") tampil dengan gaya yang sama tetapi tidak bisa diklik, nilai kosong tidak tampil.
 */
export function TautanNilai({ nilai, children, className }: { nilai: string | null | undefined; children: ReactNode; className?: string }) {
  const t = jenisTautan(nilai);
  if (t.jenis === "kosong") return null;
  if (t.jenis === "placeholder") {
    return (
      <span className={className} title={`Belum tersedia: ${t.teks}`} aria-disabled="true">
        {children}
      </span>
    );
  }
  return (
    <a href={t.href} className={className} {...(t.jenis === "url" ? { target: "_blank", rel: "noopener noreferrer" } : {})}>
      {children}
    </a>
  );
}

/**
 * Gambar konten (poster kegiatan, sampul berita). Bila belum ada gambar, tampil kotak placeholder bergradien
 * seperti desain. Ukuran eksplisit dipakai next/image untuk menghindari pergeseran tata letak.
 */
export function GambarKonten({
  path,
  alt,
  placeholder,
  lebar,
  tinggi,
  sizes,
  prioritas,
  className,
  nada = "rose",
}: {
  path: string | null | undefined;
  alt: string;
  placeholder: string;
  lebar: number;
  tinggi: number;
  sizes: string;
  prioritas?: boolean;
  className?: string;
  /** Nada kotak placeholder: rose (G5, G9) atau crimson (G3). */
  nada?: "rose" | "crimson";
}) {
  const src = path ? urlMedia(path) : null;
  if (src) {
    return (
      <Image
        src={src}
        alt={alt}
        width={lebar}
        height={tinggi}
        sizes={sizes}
        priority={prioritas}
        className={cn("h-auto w-full object-cover", className)}
        style={{ aspectRatio: `${lebar} / ${tinggi}` }}
      />
    );
  }
  return (
    <div
      role="img"
      aria-label={placeholder}
      className={cn(
        "flex w-full items-center justify-center text-[0.9375rem]",
        nada === "crimson"
          ? "bg-[linear-gradient(135deg,#7e2336_0%,#ad4a5e_100%)] text-teks-terang"
          : "bg-[linear-gradient(135deg,#ecc1cb_0%,#e6a9b8_100%)] text-tinta-lembut",
        className,
      )}
      style={{ aspectRatio: `${lebar} / ${tinggi}` }}
    >
      <span aria-hidden="true">{placeholder}</span>
    </div>
  );
}

/** Label kecil mono huruf besar (BERITA · 15 DES 2026). */
export function Meta({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("font-mono text-[0.75rem] leading-snug tracking-[0.08em] uppercase", className)}>{children}</p>;
}

/** Placeholder ringan saat bagian berbasis database sedang dimuat (fallback <Suspense>). */
export function Memuat({ tinggi = "h-64", label = "Memuat", className }: { tinggi?: string; label?: string; className?: string }) {
  return (
    <div role="status" aria-busy="true" data-pemuat className={cn("flex items-center justify-center rounded-[14px] bg-rose/10 text-teks-terang", tinggi, className)}>
      <span className="eyebrow">{label}…</span>
    </div>
  );
}

/** Kepala isi keping: eyebrow kecil crimson dan judul (PROFIL / Wadah peneliti ..., G1-G9). */
export function JudulKeping({
  eyebrow,
  judul,
  id,
  sebagai: Tag = "h2",
  besar,
}: {
  eyebrow?: string;
  judul: ReactNode;
  id?: string;
  sebagai?: "h1" | "h2" | "h3";
  /** Judul utama halaman detail (G3, G9). */
  besar?: boolean;
}) {
  return (
    <>
      {eyebrow && <p className="eyebrow text-[0.75rem] text-crimson">{eyebrow}</p>}
      <Tag
        id={id}
        className={cn(
          "font-semibold tracking-[-0.01em] text-tinta",
          eyebrow && "mt-1.5",
          besar ? "text-[2rem] leading-[1.12] lg:text-[2.75rem]" : "text-[1.5rem] leading-[1.2] lg:text-[1.75rem]",
        )}
      >
        {judul}
      </Tag>
    </>
  );
}

/** Lingkaran foto organik dengan teks "Foto" (G1 pengurus, G3 narasumber); dipakai selama belum ada foto. */
export function FotoPlaceholder({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "flex items-center justify-center rounded-[48%_52%_46%_54%/56%_50%_50%_44%] bg-[linear-gradient(160deg,#f6cad5_0%,#eab0bf_100%)] text-[0.8125rem] text-crimson",
        className,
      )}
    >
      Foto
    </div>
  );
}

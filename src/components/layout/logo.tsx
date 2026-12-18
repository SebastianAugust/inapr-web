import Link from "next/link";
import { cn } from "@/lib/cn";

/**
 * Placeholder logo. Desain memakai gambar "Logo INAPR" yang belum tersedia; sementara tampil
 * sebagai teks. Ganti isi komponen ini saat berkas logo resmi ada (mis. public/logo.svg).
 */
export function Logo({ kotak = false, className }: { kotak?: boolean; className?: string }) {
  return (
    <Link
      href="/"
      aria-label="INAPR, ke beranda"
      className={cn(
        "sentuh inline-flex items-center font-semibold tracking-[0.08em] text-crimson",
        kotak ? "h-8 rounded-[6px] bg-putih px-3.5 text-[0.9375rem]" : "text-[1.25rem]",
        className,
      )}
    >
      INAPR
    </Link>
  );
}

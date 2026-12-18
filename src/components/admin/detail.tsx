// Bagian halaman detail admin (B2 dan turunannya: detail anggota, detail invoice).
import type { ReactNode } from "react";
import { bagianTanggal } from "@/lib/publik/format";

/** "13 Des 2026 · 10.42" */
export function waktuLengkap(waktu: Date): string {
  const b = bagianTanggal(waktu);
  return `${b.tgl} ${b.bulanPendek} ${b.tahun} · ${b.jam}`;
}

/** Kartu putih B2: sudut kiri atas dan kanan bawah membulat besar, bayangan keras lembut. */
export const KELAS_KARTU_B2 =
  "rounded-tl-[36px] rounded-tr-[14px] rounded-br-[36px] rounded-bl-[14px] bg-putih p-[30px] shadow-[8px_10px_0_0_rgb(74_15_32_/_0.12)]";

export function BarisData({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid gap-1 border-t border-tinta/15 py-3.5 sm:grid-cols-[166px_minmax(0,1fr)] sm:gap-4">
      <dt className="text-[0.9375rem] text-teks-sekunder">{label}</dt>
      <dd className="text-[1.0625rem] font-medium break-words">{children}</dd>
    </div>
  );
}

/** Kartu putih kolom kanan B2 (Bukti pembayaran): hanya sudut kanan bawah membulat besar. */
export const KELAS_KARTU_KANAN =
  "rounded-tl-[14px] rounded-tr-[14px] rounded-br-[36px] rounded-bl-[14px] bg-putih p-[30px] shadow-[8px_10px_0_0_rgb(74_15_32_/_0.12)]";

/** Kartu rose B2 (Keputusan). */
export const KELAS_KARTU_ROSE =
  "rounded-tl-[14px] rounded-tr-[14px] rounded-br-[36px] rounded-bl-[14px] bg-rose-muda p-[30px] shadow-[8px_10px_0_0_rgb(74_15_32_/_0.12)]";

/** Kepala halaman detail: eyebrow, judul, dan pil status di kanan (B2). */
export function KepalaDetail({ eyebrow, judul, kanan }: { eyebrow: string; judul: ReactNode; kanan?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <p className="eyebrow text-crimson">{eyebrow}</p>
        <h1 className="mt-1 text-[2.25rem] leading-tight font-semibold tracking-[-0.02em] break-words text-tinta">{judul}</h1>
      </div>
      {kanan}
    </header>
  );
}

/** Pemberitahuan hasil aksi (role=status). */
export function Pemberitahuan({ nada, children }: { nada: "sukses" | "peringatan" | "bahaya"; children: ReactNode }) {
  const warna = { sukses: "bg-sukses-latar text-sukses-tua", peringatan: "bg-peringatan-latar text-peringatan-teks", bahaya: "bg-bahaya-latar text-bahaya-tua" }[nada];
  return (
    <p role="status" className={`mt-6 rounded-[14px] px-5 py-3.5 text-[0.9375rem] font-semibold ${warna}`}>
      {children}
    </p>
  );
}

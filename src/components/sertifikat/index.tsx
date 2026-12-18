// Komponen bersama halaman sertifikat (N6, H3) dan cek kartu anggota: kartu hasil berwarna, baris data, dan
// pratinjau sertifikat (versi HTML dari PDF N5 untuk tampilan "Sertifikatmu siap").
import type { ReactNode } from "react";
import { PuzzlePiece, type SudutBesar } from "@/components/puzzle";
import { IkonCentang } from "@/components/ui/ikon";
import { cn } from "@/lib/cn";
import { formatTanggal } from "@/lib/publik/format";

export type NadaHasil = "sukses" | "peringatan" | "rose" | "bahaya";

const LATAR: Record<NadaHasil, string> = {
  sukses: "var(--color-sukses-latar)",
  peringatan: "var(--color-peringatan-latar)",
  rose: "var(--color-keping-2)",
  bahaya: "var(--color-bahaya-latar)",
};

const EYEBROW: Record<NadaHasil, string> = {
  sukses: "text-sukses-tua",
  peringatan: "text-peringatan-teks",
  rose: "text-crimson",
  bahaya: "text-bahaya-tua",
};

/** Kartu hasil (N6 A/B/C, H3 A/B). `ikon` menampilkan lingkaran centang (sukses) atau tanda seru (bahaya). */
export function KartuHasil({
  nada,
  eyebrow,
  judul,
  ikon,
  sudut = "kanan-atas",
  children,
  className,
}: {
  nada: NadaHasil;
  eyebrow?: string;
  judul: ReactNode;
  ikon?: boolean;
  sudut?: SudutBesar;
  children?: ReactNode;
  className?: string;
}) {
  return (
    <PuzzlePiece warna={LATAR[nada]} sudut={sudut} className={className} kelasIsi="lg:px-[36px]! lg:py-[32px]!" sebagai="section">
      <div role="status" aria-live="polite">
        {eyebrow && <p className={cn("eyebrow mb-2.5 text-[0.75rem]", EYEBROW[nada])}>{eyebrow}</p>}
        <div className="flex items-center gap-3.5">
          {ikon && nada === "sukses" && (
            <span aria-hidden="true" className="inline-flex size-[52px] shrink-0 items-center justify-center rounded-full bg-sukses-tua text-putih">
              <IkonCentang ukuran={22} strokeWidth={2.5} />
            </span>
          )}
          {ikon && nada === "bahaya" && (
            <span aria-hidden="true" className="inline-flex size-[52px] shrink-0 items-center justify-center rounded-full bg-bahaya text-[1.5rem] font-semibold text-putih">
              !
            </span>
          )}
          <h2 className="text-[1.5rem] leading-[1.15] font-semibold tracking-[-0.01em] text-tinta lg:text-[1.875rem]">{judul}</h2>
        </div>
        {children}
      </div>
    </PuzzlePiece>
  );
}

/** Tabel label-nilai di kartu "Sertifikat ini sah." (H3). */
export function BarisData({ baris }: { baris: Array<[string, ReactNode]> }) {
  return (
    <dl className="mt-6 border-t border-sukses-tua/25">
      {baris.map(([label, nilai]) => (
        <div key={label} className="grid grid-cols-[minmax(0,140px)_1fr] gap-4 border-b border-sukses-tua/25 py-3 sm:grid-cols-[166px_1fr]">
          <dt className="text-[1rem] text-sukses-tua">{label}</dt>
          <dd className="text-[1.0625rem] font-semibold break-words text-tinta">{nilai}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * Pratinjau sertifikat (N6 A): versi HTML kecil dari PDF sertifikat. Hanya gambaran; dokumen resmi adalah PDF
 * yang diunduh. Disembunyikan dari pembaca layar (isinya sudah dibacakan oleh kartu).
 */
export function PratinjauSertifikat({
  nama,
  nomorAnggota,
  judul,
  tanggal,
  kode,
  jabatan,
  className,
}: {
  jabatan: string;
  nama: string;
  nomorAnggota: string;
  judul: string;
  tanggal: Date;
  kode: string;
  className?: string;
}) {
  return (
    <div aria-hidden="true" className={cn("relative rounded-tl-[22px] rounded-tr-[8px] rounded-br-[22px] rounded-bl-[8px] bg-[#832034] p-[7px] shadow-keping", className)}>
      <span className="absolute top-[3px] left-1/2 size-3.5 -translate-x-1/2 rounded-full bg-[#861e35]" />
      <span className="absolute bottom-[3px] left-1/2 size-3.5 -translate-x-1/2 rounded-full bg-[#861e35]" />
      <div className="rounded-tl-[16px] rounded-tr-[4px] rounded-br-[16px] rounded-bl-[4px] bg-[#fffafa] p-[7px]">
        <div className="rounded-tl-[12px] rounded-tr-[4px] rounded-br-[12px] rounded-bl-[4px] border border-[#edb8c7] px-4 pt-3 pb-3 text-center">
          <p className="text-left text-[0.5rem] font-bold tracking-[0.1em] text-crimson">INAPR</p>
          <p className="mt-2 font-mono text-[0.4375rem] tracking-[0.3em] text-crimson">SERTIFIKAT KEHADIRAN</p>
          <p className="mt-1.5 text-[0.5625rem] text-teks-sekunder">diberikan kepada</p>
          <p className="mt-0.5 truncate text-[1.125rem] leading-tight font-bold text-tinta">{nama}</p>
          <p className="mt-0.5 font-mono text-[0.4375rem] text-crimson">Anggota INAPR No. {nomorAnggota}</p>
          <p className="mx-auto mt-2 line-clamp-3 max-w-[92%] text-[0.5625rem] leading-snug text-tinta">
            atas kehadirannya dalam webinar <strong className="font-bold">{judul}</strong> yang diselenggarakan pada {formatTanggal(tanggal)}.
          </p>
          <div className="mt-3 flex items-end justify-between gap-3 text-left">
            <div className="flex items-end gap-1.5">
              <span className="inline-flex size-6 items-center justify-center rounded-[3px] border border-tinta font-mono text-[0.3125rem] text-tinta">QR</span>
              <span className="font-mono text-[0.375rem] leading-tight text-tinta-lembut">No. {kode}</span>
            </div>
            <span className="w-20 border-t border-tinta-lembut pt-0.5 text-center text-[0.375rem] text-crimson">{jabatan}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

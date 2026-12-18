import { PanahKanan, PilStatus, TautanAksi } from "@/components/admin";
import { STATUS_PENDAFTARAN_TAMPIL } from "@/lib/admin/aturan";
import type { BarisPendaftaran } from "@/lib/admin/data";
import { cn } from "@/lib/cn";
import { formatTglBulan } from "@/lib/publik/format";

const AKSEN = { menunggu: "border-l-peringatan", disetujui: "border-l-sukses", ditolak: "border-l-bahaya" } as const;

/** Satu baris pendaftaran berbentuk kartu (B1 "Perlu diperiksa", daftar Pendaftaran). */
export function BarisPendaftaranKartu({ b }: { b: BarisPendaftaran }) {
  const menunggu = b.status === "menunggu";
  return (
    <li
      className={cn(
        "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 rounded-[14px] border-l-[6px] bg-putih py-3.5 pr-6 pl-[22px] shadow-[5px_6px_0_0_rgb(74_15_32_/_0.12)] sm:grid-cols-[minmax(0,1fr)_88px_112px_92px] sm:min-h-[73px]",
        AKSEN[b.status],
      )}
    >
      <div className="min-w-0">
        <p className="truncate text-[1.0625rem] font-semibold">{b.nama}</p>
        <p className="truncate text-[0.9375rem] text-teks-sekunder">{b.institusi}</p>
      </div>
      <p className="hidden font-mono text-[0.875rem] sm:block">{formatTglBulan(b.dikirim)}</p>
      <div className="hidden sm:block">
        <PilStatus status={STATUS_PENDAFTARAN_TAMPIL[b.status]} />
      </div>
      <div className="text-right">
        <TautanAksi href={`/admin/pendaftaran/${b.id}`} label={`${menunggu ? "Periksa" : "Lihat"} pendaftaran ${b.nama}`}>
          {menunggu ? "Periksa" : "Lihat"} <PanahKanan />
        </TautanAksi>
      </div>
    </li>
  );
}


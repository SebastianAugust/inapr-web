// Komponen halaman anggota (H2): pratinjau kartu anggota versi HTML dari PDF N5. Dokumen resmi tetap PDF yang
// diunduh; pratinjau disembunyikan dari pembaca layar karena isinya sudah dibacakan di kartu Status.
import { cn } from "@/lib/cn";
import { formatTanggalKalender } from "@/lib/publik/format";

const BENTUK_FOTO = "rounded-tl-[40%] rounded-tr-[10%] rounded-br-[40%] rounded-bl-[10%]";

export function PratinjauKartu({
  nama,
  institusi,
  nomorAnggota,
  berlakuSampai,
  fotoSrc,
  penandatangan,
  className,
}: {
  nama: string;
  institusi: string;
  nomorAnggota: string;
  /** "YYYY-MM-DD" */
  berlakuSampai: string;
  /** URL foto milik anggota; null = kartu tanpa foto (bingkai "Foto" bergaris putus). */
  fotoSrc: string | null;
  penandatangan: { nama: string; jabatan: string };
  className?: string;
}) {
  return (
    <div aria-hidden="true" className={cn("relative w-full max-w-[428px]", className)}>
      {/* Tonjolan kecil di tepi kanan, seperti board H2. */}
      <span className="absolute top-1/2 -right-[14px] h-[18px] w-[22px] -translate-y-1/2 rounded-r-full bg-crimson" />
      <div className="relative aspect-[770/486] overflow-hidden rounded-tl-[16px] rounded-tr-[6px] rounded-br-[16px] rounded-bl-[6px] bg-[linear-gradient(135deg,#4d1020_0%,#7e2236_55%,#ad475c_100%)] p-[5.2%] text-putih shadow-keping">
        <div className="flex items-start justify-between">
          <span className="rounded-[7px] bg-putih px-2.5 py-1 text-[0.6875rem] leading-none font-bold tracking-[0.12em] text-crimson">INAPR</span>
          <span className="text-right font-mono text-[0.5rem] leading-[1.5] tracking-[0.12em] text-teks-terang-lembut">
            KARTU ANGGOTA
            <br />
            INAPR.ORG
          </span>
        </div>
        <div className="mt-[7%] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-[clamp(1rem,4.6vw,1.5rem)] leading-tight font-bold">{nama}</p>
            <p className="mt-0.5 truncate text-[0.6875rem] text-teks-terang-lembut">{institusi}</p>
            <p className="mt-3 font-mono text-[clamp(0.875rem,3.6vw,1.125rem)] tracking-[0.04em]">{nomorAnggota}</p>
          </div>
          {fotoSrc ? (
            // Foto privat disajikan route sendiri (/akun/foto, no-store); next/image tidak dipakai agar tidak di-cache.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={fotoSrc} alt="" className={cn("aspect-[72/90] w-[17%] shrink-0 object-cover", BENTUK_FOTO)} />
          ) : (
            <span
              className={cn(
                "flex aspect-[72/90] w-[17%] shrink-0 items-center justify-center border border-dashed border-putih/60 bg-putih/10 text-[0.5rem] text-teks-terang-lembut",
                BENTUK_FOTO,
              )}
            >
              Foto
            </span>
          )}
        </div>
        <div className="absolute right-[5.2%] bottom-[7%] left-[5.2%] flex items-end justify-between gap-3">
          <div>
            <p className="text-[0.5625rem] text-teks-terang-lembut">Berlaku sampai</p>
            <p className="text-[0.75rem] font-bold">{formatTanggalKalender(berlakuSampai)}</p>
          </div>
          <div className="w-[30%] border-t border-putih/70 pt-1 text-right">
            <p className="truncate text-[0.5rem] font-bold">{penandatangan.nama}</p>
            <p className="truncate text-[0.4375rem] text-teks-terang-lembut">{penandatangan.jabatan}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

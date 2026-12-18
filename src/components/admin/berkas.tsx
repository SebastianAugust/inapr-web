// Pratinjau berkas privat untuk admin (B2 bukti pembayaran dan foto). Berkas disajikan lewat route terproteksi
// /admin/berkas/[...jalur] yang memeriksa sesi admin di setiap permintaan.
import { formatUkuran } from "@/lib/admin/aturan";
import type { BerkasTampil } from "@/lib/admin/data";
import { IkonBerkas } from "@/components/ui/ikon";

export function urlBerkas(path: string): string {
  return `/admin/berkas/${path}`;
}

/** Kotak pratinjau bukti (gambar tampil langsung; PDF sebagai tautan) + "1,2 MB · JPG" + tautan buka di tab baru. */
export function PratinjauBukti({ bukti, judul }: { bukti: BerkasTampil; judul: string }) {
  if (!bukti) {
    return (
      <div className="flex h-[250px] items-center justify-center rounded-[24px] bg-[linear-gradient(135deg,#f4e4e6,#ead3d6)] px-6 text-center text-teks-sekunder">
        Bukti pembayaran tidak ditemukan.
      </div>
    );
  }
  const url = urlBerkas(bukti.path);
  const gambar = bukti.jenis !== "pdf";
  return (
    <>
      <a
        href={url}
        target="_blank"
        rel="noopener"
        aria-label={`${judul}, buka di tab baru`}
        className="flex h-[250px] items-center justify-center overflow-hidden rounded-[24px] bg-[linear-gradient(135deg,#f4e4e6,#ead3d6)]"
      >
        {gambar ? (
          // Berkas privat dari route terproteksi: next/image tidak dipakai (tidak boleh di-cache atau dioptimasi publik).
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt={judul} className="h-full w-full object-contain" />
        ) : (
          <span className="flex flex-col items-center gap-2 text-teks-sekunder">
            <IkonBerkas ukuran={40} />
            <span>Dokumen PDF, buka untuk melihat</span>
          </span>
        )}
      </a>
      <p className="mt-3 flex flex-wrap items-center justify-between gap-2 font-mono text-[0.8125rem] text-teks-sekunder">
        <span>
          {formatUkuran(bukti.ukuran)} · {bukti.jenis.toUpperCase()}
        </span>
        <a href={url} target="_blank" rel="noopener" className="font-sans text-[0.9375rem] font-semibold text-crimson underline-offset-4 hover:underline">
          Buka bukti
        </a>
      </p>
    </>
  );
}

/** Foto pendaftar berbentuk daun (B2 kiri atas). */
export function FotoDaun({ foto, nama }: { foto: BerkasTampil; nama: string }) {
  const bentuk = "size-[84px] shrink-0 overflow-hidden rounded-tl-[42px] rounded-tr-[12px] rounded-br-[42px] rounded-bl-[42px] bg-rose";
  if (!foto) {
    return (
      <div className={`${bentuk} flex items-center justify-center text-[0.8125rem] text-crimson`} aria-hidden="true">
        Foto
      </div>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={urlBerkas(foto.path)} alt={`Foto ${nama}`} className={`${bentuk} object-cover`} />
  );
}

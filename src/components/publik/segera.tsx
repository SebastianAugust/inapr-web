// SEMENTARA: pengganti rute /kegiatan/[slug]/daftar sampai formulir daftar webinar (N4) dibuat. Tujuannya agar tautan "Daftar" tidak 404 (dan prefetch tidak memunculkan galat konsol).
import { KELAS_HALAMAN, KepalaHalaman, TautanPanah } from "./index";

export function HalamanSegera({ eyebrow, judul, kembali }: { eyebrow: string; judul: string; kembali: { href: string; label: string } }) {
  return (
    <div className={KELAS_HALAMAN}>
      <KepalaHalaman eyebrow={eyebrow} judul={judul} deskripsi="Formulir pendaftaran sedang disiapkan." />
      <TautanPanah href={kembali.href} arah="kiri" className="mt-8 text-[1.0625rem] text-teks-terang">
        {kembali.label}
      </TautanPanah>
    </div>
  );
}

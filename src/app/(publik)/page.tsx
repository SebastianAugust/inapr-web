import type { Metadata } from "next";
import { Suspense } from "react";
import { PetaSiluet } from "@/components/peta";
import { Memuat } from "@/components/publik";
import {
  BagianAcara,
  BagianBeritaPublikasi,
  BagianBidang,
  BagianDirektori,
  BagianKeanggotaan,
  BagianTentang,
  KartuHero,
} from "@/components/publik/beranda";
import { Starfield } from "@/components/starfield";
import { anggotaTerbaru, ambilPengaturanPublik, daftarBerita, daftarPublikasi, kegiatanLalu, kegiatanMendatang } from "@/lib/publik/data";
import { UKURAN_HALAMAN_DIREKTORI } from "@/lib/publik/direktori";
import { DESKRIPSI_ORGANISASI } from "@/lib/navigasi";
import { cache } from "react";

export const metadata: Metadata = {
  title: { absolute: "INAPR · Indonesian Association for Pattern Recognition" },
  description: `${DESKRIPSI_ORGANISASI} Kegiatan, direktori anggota, berita, dan publikasi pengenalan pola di Indonesia.`,
  alternates: { canonical: "/" },
};

/** Acara untuk hero dan agenda (dipakai dua bagian, dibaca sekali per permintaan). */
const dataAcara = cache(async () => {
  const [mendatang, lalu] = await Promise.all([kegiatanMendatang({ batas: 4 }), kegiatanLalu({ batas: 2 })]);
  return { mendatang, lalu: lalu.baris };
});

async function KartuHeroData() {
  const { mendatang, lalu } = await dataAcara();
  // E1: prioritaskan acara yang ditandai "tampil di beranda", lalu acara terdekat.
  const berikutnya = mendatang.find((k) => k.tampilDiBeranda) ?? mendatang[0];
  if (berikutnya) return <KartuHero acara={berikutnya} mode="berikutnya" />;
  if (lalu[0]) return <KartuHero acara={lalu[0]} mode="terakhir" />;
  return null; // E1 C: hero hanya berisi peta.
}

async function IsiBeranda() {
  const [{ mendatang, lalu }, anggota, pengaturan, berita, publikasi] = await Promise.all([
    dataAcara(),
    anggotaTerbaru(UKURAN_HALAMAN_DIREKTORI),
    ambilPengaturanPublik(),
    daftarBerita({ batas: 3 }),
    daftarPublikasi({ batas: 3 }),
  ]);
  // E1 C: tanpa acara sama sekali, bagian agenda disembunyikan dan nomor bagian berikutnya bergeser.
  const adaAgenda = mendatang.length > 0 || lalu.length > 0;
  const nomor = (n: number) => String(adaAgenda || n < 2 ? n : n - 1).padStart(2, "0");

  return (
    <>
      <BagianTentang />
      <BagianBidang nomor={nomor(1)} />
      {adaAgenda && <BagianAcara nomor={nomor(2)} mendatang={mendatang} lalu={lalu} />}
      <BagianDirektori nomor={nomor(3)} anggota={anggota} />
      <BagianKeanggotaan nomor={nomor(4)} biaya={pengaturan.biayaKeanggotaan} batasUnggahByte={pengaturan.batasUnggahByte} />
      {(berita.baris.length > 0 || publikasi.length > 0) && (
        <BagianBeritaPublikasi nomor={nomor(5)} berita={berita.baris} publikasi={publikasi} />
      )}
    </>
  );
}

/** Beranda (P3) dengan keadaan tanpa acara (E1). */
export default function Beranda() {
  return (
    <div className="relative isolate bg-[image:var(--latar-beranda)] pb-16 lg:pb-[96px]">
      <Starfield className="-z-10" />
      <h1 className="sr-only">INAPR, Indonesian Association for Pattern Recognition</h1>
      <section aria-label="Sorotan" className="relative min-h-[520px] overflow-hidden sm:min-h-[760px] lg:min-h-[1250px]">
        <div className="wadah relative z-10 pt-12 lg:pt-[120px]">
          <Suspense fallback={null}>
            <KartuHeroData />
          </Suspense>
        </div>
        <PetaSiluet className="pointer-events-none absolute bottom-6 left-[2%] w-[98.5%] lg:bottom-[50px]" />
      </section>
      <Suspense fallback={<Memuat tinggi="h-[1200px]" className="wadah mt-12 bg-transparent" />}>
        <IsiBeranda />
      </Suspense>
    </div>
  );
}

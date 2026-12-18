import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChipTautan, GambarKonten, KELAS_HALAMAN, KELAS_TAUTAN_GARIS, KepalaHalaman, Memuat, Meta } from "@/components/publik";
import { KartuBerita, metaBerita } from "@/components/publik/berita";
import { PuzzlePiece, type SudutBesar } from "@/components/puzzle";
import { KATEGORI_BERITA } from "@/db/schema";
import { cn } from "@/lib/cn";
import { daftarBerita } from "@/lib/publik/data";
import { LABEL_KATEGORI_BERITA } from "@/lib/publik/label";
import { hrefDenganKueri, jumlahMuat, pilihan, satu, type SearchParams } from "@/lib/publik/parameter";

export const metadata: Metadata = {
  title: "Berita",
  description: "Pengumuman, liputan kegiatan, dan informasi untuk anggota INAPR.",
  alternates: { canonical: "/berita" },
};

/** Satu berita utama + kelipatan 6 kartu (dua baris tiga kolom) per "Muat berita lainnya". */
const PER_MUAT = 6;
const SUDUT: SudutBesar[] = ["kanan-atas", "kanan-bawah", "kiri-atas", "tidak"];

async function DaftarBerita({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const kategori = pilihan(satu(sp, "kategori"), KATEGORI_BERITA);
  const muat = jumlahMuat(satu(sp, "muat"));
  const { baris, total } = await daftarBerita({ batas: 1 + PER_MUAT * muat, kategori });
  const [utama, ...lain] = baris;
  const sisaBaris = lain.length % 3;

  return (
    <>
      <nav aria-label="Saring kategori berita" className="mt-7 flex flex-wrap gap-2.5">
        <ChipTautan href="/berita" aktif={!kategori}>
          Semua
        </ChipTautan>
        {KATEGORI_BERITA.map((k) => (
          <ChipTautan key={k} href={`/berita?kategori=${k}`} aktif={kategori === k}>
            {LABEL_KATEGORI_BERITA[k]}
          </ChipTautan>
        ))}
      </nav>

      {!utama ? (
        <p className="mt-8 text-[1.0625rem] text-teks-terang">Belum ada berita{kategori ? " di kategori ini" : ""}.</p>
      ) : (
        <>
          <PuzzlePiece sebagai="article" warna={1} sudut="kiri-atas" className="mt-8 max-w-[880px]" kelasIsi="lg:px-[30px]! lg:py-[30px]!">
            <GambarKonten
              path={utama.gambarPath}
              alt={utama.judul}
              placeholder="Gambar"
              lebar={804}
              tinggi={260}
              sizes="(min-width: 1024px) 804px, 100vw"
              prioritas
              className="rounded-tl-[12px] rounded-tr-[12px] rounded-br-[28px] rounded-bl-[12px]"
            />
            <Meta className="mt-6 text-teks-sekunder">{metaBerita(utama, true)}</Meta>
            <h2 className="mt-2 text-[2rem] leading-tight font-semibold tracking-[-0.015em] text-tinta lg:text-[2.25rem]">{utama.judul}</h2>
            <p className="mt-2 text-[1.0625rem] text-tinta-lembut">{utama.ringkasan}</p>
            <Link href={`/berita/${utama.slug}`} className={`${KELAS_TAUTAN_GARIS} mt-4 text-[1.0625rem] text-crimson`}>
              Baca selengkapnya<span className="sr-only">: {utama.judul}</span>
            </Link>
          </PuzzlePiece>

          {lain.length > 0 && (
            <ul className="mt-8 grid max-w-[1100px] gap-x-[34px] gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
              {lain.map((b, i) => {
                // Kartu yang sendirian di baris terakhir dibentangkan selebar baris (G5).
                const lebar = sisaBaris === 1 && i === lain.length - 1;
                return (
                  <li key={b.slug} className={cn(lebar && "lg:col-span-3")}>
                    <KartuBerita b={b} sudut={lebar ? "tidak" : SUDUT[i % 3]} warna={lebar ? 3 : (((i % 3) + 1) as 1 | 2 | 3)} className="h-full" />
                  </li>
                );
              })}
            </ul>
          )}

          {total > baris.length && (
            <Link
              href={hrefDenganKueri("/berita", { kategori, muat: muat + 1 })}
              scroll={false}
              className="mt-8 inline-block text-[1.0625rem] font-semibold text-teks-terang hover:underline"
            >
              Muat berita lainnya
            </Link>
          )}
        </>
      )}
    </>
  );
}

/** Berita (G5). */
export default function HalamanBerita({ searchParams }: PageProps<"/berita">) {
  return (
    <div className={KELAS_HALAMAN}>
      <KepalaHalaman eyebrow="Berita" judul="Kabar dari INAPR" deskripsi="Pengumuman, liputan kegiatan, dan informasi untuk anggota." />
      <Suspense fallback={<Memuat tinggi="h-[900px]" className="mt-8 max-w-[1100px]" />}>
        <DaftarBerita searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { GambarKonten, KELAS_HALAMAN, KELAS_TAUTAN_GARIS, Memuat, Meta, Remah, TautanPanah } from "@/components/publik";
import { KartuBerita, metaBerita } from "@/components/publik/berita";
import { SalinTautan } from "@/components/publik/salin-tautan";
import { PuzzlePiece } from "@/components/puzzle";
import { getSiteUrl } from "@/lib/env";
import { beritaDenganSlug, beritaLainnya } from "@/lib/publik/data";
import { menitBaca } from "@/lib/publik/format";
import { IsiKaya } from "@/components/publik/teks-kaya";
import { isiPolos } from "@/lib/publik/isi";
import { LABEL_KATEGORI_BERITA } from "@/lib/publik/label";

export async function generateMetadata({ params }: PageProps<"/berita/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const b = await beritaDenganSlug(slug);
  if (!b) return { title: "Berita tidak ditemukan", robots: { index: false } };
  return {
    title: b.judul,
    description: b.ringkasan,
    alternates: { canonical: `/berita/${b.slug}` },
    openGraph: {
      type: "article",
      title: b.judul,
      description: b.ringkasan,
      publishedTime: b.terbitPada?.toISOString(),
    },
  };
}

async function Artikel({ params }: { params: PageProps<"/berita/[slug]">["params"] }) {
  const { slug } = await params;
  const b = await beritaDenganSlug(slug);
  if (!b) notFound();
  const lain = await beritaLainnya(b.slug, 3);
  const url = `${getSiteUrl()}/berita/${b.slug}`;
  const teksBagikan = encodeURIComponent(`${b.judul} ${url}`);

  return (
    <>
      <Remah
        jejak={[
          { label: "Berita", href: "/berita" },
          { label: LABEL_KATEGORI_BERITA[b.kategori], href: `/berita?kategori=${b.kategori}` },
          { label: b.judul },
        ]}
      />
      <div className="mt-5 grid items-start gap-10 lg:grid-cols-[minmax(0,840px)_380px] lg:gap-[60px]">
        <PuzzlePiece sebagai="article" warna={1} sudut="tidak" kelasIsi="lg:px-[34px]! lg:py-[34px]!">
          <GambarKonten
            path={b.gambarPath}
            alt={b.judul}
            placeholder="Gambar sampul"
            lebar={772}
            tinggi={306}
            sizes="(min-width: 1024px) 772px, 100vw"
            prioritas
            className="rounded-tl-[12px] rounded-tr-[12px] rounded-br-[40px] rounded-bl-[12px]"
          />
          <Meta className="mt-6 text-teks-sekunder">{metaBerita(b, true)}</Meta>
          <h1 className="mt-2 text-[2.25rem] leading-[1.1] font-semibold tracking-[-0.02em] text-tinta lg:text-[2.75rem]">{b.judul}</h1>
          <p className="mt-3 text-[0.9375rem] text-teks-sekunder">
            {b.penulis ? `Oleh ${b.penulis} · ` : ""}
            {menitBaca(isiPolos(b.isi))} menit baca
          </p>
          <IsiKaya
            teks={b.isi}
            className="mt-5 text-[1.0625rem] leading-relaxed text-tinta-lembut"
            kelasKutipan="my-6 border-l-[6px] border-crimson py-1 pl-5 text-[1.375rem] leading-snug font-semibold whitespace-pre-line text-tinta"
          />
          <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-3 border-t border-tinta/15 pt-5">
            <span className="eyebrow text-[0.75rem] text-teks-sekunder">Bagikan</span>
            <SalinTautan url={url} className={`${KELAS_TAUTAN_GARIS} text-[1rem] text-crimson`} />
            <a
              href={`https://wa.me/?text=${teksBagikan}`}
              target="_blank"
              rel="noopener noreferrer"
              className={`${KELAS_TAUTAN_GARIS} text-[1rem] text-crimson`}
            >
              WhatsApp
            </a>
            <a
              href={`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(b.judul)}`}
              target="_blank"
              rel="noopener noreferrer"
              className={`${KELAS_TAUTAN_GARIS} text-[1rem] text-crimson`}
            >
              Telegram
            </a>
          </div>
        </PuzzlePiece>
        <aside aria-labelledby="judul-lainnya">
          <h2 id="judul-lainnya" className="eyebrow pt-1 text-teks-terang">
            Berita lainnya
          </h2>
          {lain.length === 0 ? (
            <p className="mt-3 text-[1rem] text-teks-terang-lembut">Belum ada berita lain.</p>
          ) : (
            <ul className="mt-3 flex flex-col gap-6">
              {lain.map((x) => (
                <li key={x.slug}>
                  <KartuBerita b={x} sudut="kanan-atas" warna={1} ringkasan={false} />
                </li>
              ))}
            </ul>
          )}
          <TautanPanah href="/berita" arah="kiri" className="mt-6 text-[1.0625rem] text-teks-terang">
            Kembali ke semua berita
          </TautanPanah>
        </aside>
      </div>
    </>
  );
}

/** Artikel berita (G9). */
export default function HalamanArtikel({ params }: PageProps<"/berita/[slug]">) {
  return (
    <div className={KELAS_HALAMAN}>
      <Suspense fallback={<Memuat tinggi="h-[900px]" className="mt-12" />}>
        <Artikel params={params} />
      </Suspense>
    </div>
  );
}

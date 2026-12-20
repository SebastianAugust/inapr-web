import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { ChipTautan, KELAS_HALAMAN, KepalaHalaman, Memuat } from "@/components/publik";
import { PuzzleStack, type SudutBesar } from "@/components/puzzle";
import { TombolTautan } from "@/components/ui/tombol";
import { kegiatanLalu, kegiatanMendatang, type KegiatanRingkas } from "@/lib/publik/data";
import { bagianTanggal, formatJam } from "@/lib/publik/format";
import { LABEL_JENIS_KEGIATAN, statusPendaftaranKegiatan, type JenisKegiatan } from "@/lib/publik/kegiatan";
import { hrefDenganKueri, jumlahMuat, pilihan, satu, type SearchParams } from "@/lib/publik/parameter";
import { jenisTautan, tempatPublik } from "@/lib/publik/tautan";

export const metadata: Metadata = {
  title: "Kegiatan",
  description: "Webinar, seminar, dan workshop INAPR. Webinar terbuka untuk umum; sertifikat khusus anggota INAPR yang hadir.",
  alternates: { canonical: "/kegiatan" },
};

const JENIS = Object.keys(LABEL_JENIS_KEGIATAN) as JenisKegiatan[];
const PER_MUAT = 4;
const SUDUT: SudutBesar[] = ["tidak", "kanan-atas", "kanan-bawah", "kiri-bawah"];

function KepingMendatang({ k, sekarang }: { k: KegiatanRingkas; sekarang: Date }) {
  const t = bagianTanggal(k.mulai);
  const tempat = tempatPublik(k.lokasiAtauTautan);
  const keterangan = [tempat, formatJam(k.mulai, k.selesai), k.jenis === "webinar" ? "terbuka untuk umum" : null]
    .filter(Boolean)
    .join(" · ");
  // Pendaftaran langsung dari daftar hanya untuk webinar (formulir N4); jenis lain lewat halaman detail.
  const bisaDaftar = k.jenis === "webinar" && statusPendaftaranKegiatan(k, k.jumlahPendaftar, sekarang) === "dibuka";
  return (
    <article className="grid items-center gap-x-8 gap-y-4 sm:grid-cols-[96px_minmax(0,1fr)_auto]">
      <p className="text-crimson sm:text-center">
        <span className="block text-[3.25rem] leading-none font-semibold tracking-[-0.03em]">{t.tgl}</span>
        <span className="mt-1.5 block font-mono text-[0.75rem] leading-snug tracking-[0.06em] uppercase">
          {t.bulan}
          <br />
          {t.tahun}
        </span>
      </p>
      <div className="min-w-0">
        <span className="inline-flex rounded-full border-2 border-crimson px-3 py-0.5 text-[0.8125rem] font-semibold text-tinta">
          {LABEL_JENIS_KEGIATAN[k.jenis]}
        </span>
        <h3 className="mt-2 text-[1.5rem] leading-tight font-semibold tracking-[-0.01em] text-tinta lg:text-[1.625rem]">
          <Link href={`/kegiatan/${k.slug}`} className="sentuh hover:underline">
            {k.judul}
          </Link>
        </h3>
        <p className="mt-1.5 text-[0.9375rem] text-teks-sekunder">{keterangan}</p>
      </div>
      <TombolTautan
        href={bisaDaftar ? `/kegiatan/${k.slug}/daftar` : `/kegiatan/${k.slug}`}
        ukuran="kecil"
        className="justify-self-start px-6 sm:justify-self-end"
        aria-label={`${bisaDaftar ? "Daftar" : "Lihat detail"}: ${k.judul}`}
      >
        {bisaDaftar ? "Daftar" : "Lihat detail"}
      </TombolTautan>
    </article>
  );
}

async function DaftarKegiatan({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const jenis = pilihan(satu(sp, "jenis"), JENIS);
  const muat = jumlahMuat(satu(sp, "muat"));
  const [mendatang, lalu] = await Promise.all([
    kegiatanMendatang({ batas: 50, jenis }),
    kegiatanLalu({ batas: PER_MUAT * muat, jenis }),
  ]);
  const sekarang = new Date();

  return (
    <>
      <nav aria-label="Saring jenis kegiatan" className="mt-7 flex flex-wrap gap-2.5">
        <ChipTautan href="/kegiatan" aktif={!jenis}>
          Semua
        </ChipTautan>
        {JENIS.map((j) => (
          <ChipTautan key={j} href={`/kegiatan?jenis=${j}`} aktif={jenis === j}>
            {LABEL_JENIS_KEGIATAN[j]}
          </ChipTautan>
        ))}
      </nav>

      <section aria-labelledby="judul-akan-datang" className="mt-8 max-w-[980px]">
        <h2 id="judul-akan-datang" className="eyebrow text-teks-terang">
          Akan datang
        </h2>
        {mendatang.length === 0 ? (
          <p className="mt-4 text-[1.0625rem] text-teks-terang">Belum ada acara terjadwal. Kegiatan berikutnya akan diumumkan di sini.</p>
        ) : (
          <PuzzleStack
            sebagai="ul"
            className="mt-4"
            posisiTonjolan="bergantian"
            kartu
            keping={mendatang.map((k, i) => ({
              kunci: k.slug,
              warna: ((i % 4) + 1) as 1 | 2 | 3 | 4,
              sudut: SUDUT[i % 4],
              isi: <KepingMendatang k={k} sekarang={sekarang} />,
            }))}
          />
        )}
      </section>

      <section id="sebelumnya" aria-labelledby="judul-sebelumnya" className="mt-14 max-w-[980px] scroll-mt-6">
        <h2 id="judul-sebelumnya" className="eyebrow text-teks-terang">
          Sebelumnya
        </h2>
        {lalu.baris.length === 0 ? (
          <p className="mt-4 text-teks-terang">Belum ada kegiatan yang selesai.</p>
        ) : (
          <ul className="mt-3 border-t border-rose/25 text-teks-terang">
            {lalu.baris.map((k) => {
              const t = bagianTanggal(k.mulai);
              const materi = jenisTautan(k.tautanMateri);
              return (
                <li
                  key={k.slug}
                  className="grid grid-cols-[88px_minmax(0,1fr)] items-center gap-x-4 gap-y-1 border-b border-rose/25 py-3.5 sm:grid-cols-[128px_minmax(0,1fr)_110px_auto] lg:min-h-[62px]"
                >
                  <span className="font-mono text-[0.8125rem] text-teks-terang-lembut">
                    {t.tgl} {t.bulanPendek}
                  </span>
                  <Link href={`/kegiatan/${k.slug}`} className="sentuh text-[1.25rem] leading-snug font-semibold hover:underline">
                    {k.judul}
                  </Link>
                  <span className="col-start-2 font-mono text-[0.8125rem] tracking-[0.08em] text-teks-terang-lembut uppercase sm:col-start-auto">
                    {LABEL_JENIS_KEGIATAN[k.jenis]}
                  </span>
                  <a
                    href={materi.jenis === "url" || materi.jenis === "berkas" ? materi.href : `/kegiatan/${k.slug}#materi`}
                    {...(materi.jenis === "url" ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                    className="sentuh col-start-2 font-semibold hover:underline sm:col-start-auto sm:justify-self-end"
                  >
                    Materi dan rekaman <span aria-hidden="true">→</span>
                    <span className="sr-only">: {k.judul}</span>
                  </a>
                </li>
              );
            })}
          </ul>
        )}
        {lalu.total > lalu.baris.length && (
          <Link
            href={hrefDenganKueri("/kegiatan", { jenis, muat: muat + 1 }) + "#sebelumnya"}
            scroll={false}
            className="sentuh mt-6 inline-block text-[1.0625rem] font-semibold text-teks-terang hover:underline"
          >
            Muat kegiatan lainnya
          </Link>
        )}
      </section>
    </>
  );
}

/** Kegiatan (G2). Filter jenis dan "muat lainnya" lewat URL. */
export default function HalamanKegiatan({ searchParams }: PageProps<"/kegiatan">) {
  return (
    <div className={KELAS_HALAMAN}>
      <KepalaHalaman
        eyebrow="Kegiatan"
        judul="Webinar, seminar, dan workshop"
        deskripsi="Webinar terbuka untuk umum. Sertifikat khusus anggota INAPR yang hadir."
      />
      <Suspense fallback={<Memuat tinggi="h-[640px]" className="mt-8 max-w-[980px]" />}>
        <DaftarKegiatan searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

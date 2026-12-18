import type { Metadata } from "next";
import { Suspense } from "react";
import { ChipTautan, KELAS_HALAMAN, KELAS_TAUTAN_GARIS, KepalaHalaman, Memuat, Meta, TautanNilai } from "@/components/publik";
import { PuzzleStack } from "@/components/puzzle";
import { JENIS_PUBLIKASI } from "@/db/schema";
import { daftarPublikasi, tahunPublikasi } from "@/lib/publik/data";
import { LABEL_JENIS_PUBLIKASI } from "@/lib/publik/label";
import { hrefDenganKueri, pilihan, satu, tahunValid, type SearchParams } from "@/lib/publik/parameter";

export const metadata: Metadata = {
  title: "Publikasi",
  description: "Prosiding, jurnal, dan buletin: terbitan INAPR dan karya anggota.",
  alternates: { canonical: "/publikasi" },
};

async function DaftarPublikasi({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const jenis = pilihan(satu(sp, "jenis"), JENIS_PUBLIKASI);
  const daftarTahun = await tahunPublikasi();
  const tahunMinta = tahunValid(satu(sp, "tahun"));
  const tahun = tahunMinta && daftarTahun.includes(tahunMinta) ? tahunMinta : undefined;
  const baris = await daftarPublikasi({ jenis, tahun });

  const saring = (
    <div>
      <p className="eyebrow text-[0.75rem] text-teks-sekunder">Saring</p>
      <p id="label-jenis" className="mt-2.5 text-[0.8125rem] font-semibold text-crimson">
        Jenis
      </p>
      <nav aria-labelledby="label-jenis" className="mt-2.5 flex flex-wrap gap-2.5">
        <ChipTautan permukaan="terang" href={hrefDenganKueri("/publikasi", { tahun })} aktif={!jenis}>
          Semua
        </ChipTautan>
        {JENIS_PUBLIKASI.map((j) => (
          <ChipTautan key={j} permukaan="terang" href={hrefDenganKueri("/publikasi", { jenis: j, tahun })} aktif={jenis === j}>
            {LABEL_JENIS_PUBLIKASI[j]}
          </ChipTautan>
        ))}
      </nav>
      {daftarTahun.length > 0 && (
        <>
          <p id="label-tahun" className="mt-5 text-[0.8125rem] font-semibold text-crimson">
            Tahun
          </p>
          <nav aria-labelledby="label-tahun" className="mt-2.5 flex flex-wrap gap-2.5">
            <ChipTautan permukaan="terang" href={hrefDenganKueri("/publikasi", { jenis })} aktif={!tahun}>
              Semua
            </ChipTautan>
            {daftarTahun.map((t) => (
              <ChipTautan key={t} permukaan="terang" href={hrefDenganKueri("/publikasi", { jenis, tahun: t })} aktif={tahun === t}>
                {t}
              </ChipTautan>
            ))}
          </nav>
        </>
      )}
    </div>
  );

  const daftar = (
    <section aria-labelledby="judul-publikasi">
      <h2 id="judul-publikasi" className="eyebrow text-[0.75rem] text-teks-sekunder">
        {baris.length} publikasi
      </h2>
      {baris.length === 0 ? (
        <p className="mt-4 border-t border-tinta/15 pt-4 text-[1.0625rem] text-tinta-lembut">Belum ada publikasi untuk saringan ini.</p>
      ) : (
        <ul className="mt-3">
          {baris.map((p, i) => (
            <li key={i} className="border-t border-tinta/15 py-5 last:pb-0">
              <Meta className="text-teks-sekunder">
                {p.tahun} · {LABEL_JENIS_PUBLIKASI[p.jenis]}
              </Meta>
              <h3 className="mt-1.5 text-[1.375rem] leading-snug font-semibold tracking-[-0.01em] text-tinta">{p.judul}</h3>
              <p className="mt-1 text-[0.9375rem] text-teks-sekunder">{[p.penulis, p.penerbit].filter(Boolean).join(" · ")}</p>
              {(p.berkasPath || p.tautan) && (
                <p className="mt-3 flex flex-wrap gap-x-5 gap-y-2">
                  <TautanNilai nilai={p.berkasPath} className={`${KELAS_TAUTAN_GARIS} text-[1rem] text-crimson`}>
                    Unduh PDF<span className="sr-only">: {p.judul}</span>
                  </TautanNilai>
                  <TautanNilai nilai={p.tautan} className={`${KELAS_TAUTAN_GARIS} text-[1rem] text-crimson`}>
                    Tautan DOI<span className="sr-only">: {p.judul}</span>
                  </TautanNilai>
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );

  return (
    <PuzzleStack
      className="mt-8 max-w-[980px]"
      posisiTonjolan="kiri"
      keping={[
        { kunci: "saring", isi: saring, warna: 1, sudut: "tidak" },
        { kunci: "daftar", isi: daftar, warna: 2, sudut: "kanan-atas" },
      ]}
    />
  );
}

/** Publikasi (G6). */
export default function HalamanPublikasi({ searchParams }: PageProps<"/publikasi">) {
  return (
    <div className={KELAS_HALAMAN}>
      <KepalaHalaman eyebrow="Publikasi" judul="Prosiding, jurnal, dan buletin" deskripsi="Terbitan INAPR dan karya anggota." />
      <Suspense fallback={<Memuat tinggi="h-[900px]" className="mt-8 max-w-[980px]" />}>
        <DaftarPublikasi searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { ChipTautan, KELAS_HALAMAN, KepalaHalaman, Memuat } from "@/components/publik";
import { PuzzleStack } from "@/components/puzzle";
import { Input } from "@/components/ui/field";
import { Pagination } from "@/components/ui/pagination";
import { areaDirektori, cariDirektori } from "@/lib/publik/data";
import { UKURAN_HALAMAN_DIREKTORI } from "@/lib/publik/direktori";
import { hrefDenganKueri, nomorHalaman, satu, teksCari, type SearchParams } from "@/lib/publik/parameter";

export const metadata: Metadata = {
  title: "Direktori anggota",
  description: "Cari anggota INAPR berdasarkan nama, institusi, atau area riset.",
  alternates: { canonical: "/anggota" },
};

async function Direktori({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const q = teksCari(satu(sp, "q"));
  const daftarArea = await areaDirektori();
  const areaMinta = satu(sp, "area");
  // Area hanya diterima bila memang ada di direktori (nilai bebas dari URL tidak diteruskan ke kueri).
  const area = areaMinta && daftarArea.includes(areaMinta) ? areaMinta : undefined;
  const halamanMinta = nomorHalaman(satu(sp, "halaman"));
  const { baris, total } = await cariDirektori({ q, area, halaman: halamanMinta, ukuran: UKURAN_HALAMAN_DIREKTORI });
  const totalHalaman = Math.max(1, Math.ceil(total / UKURAN_HALAMAN_DIREKTORI));

  const saring = (
    <form action="/anggota" method="get" role="search" aria-label="Cari anggota">
      <p className="eyebrow text-[0.75rem] text-teks-sekunder">Cari</p>
      <Input
        name="q"
        type="search"
        label="Nama atau institusi"
        placeholder="Ketik untuk mencari"
        defaultValue={q}
        maxLength={100}
        className="mt-2"
      />
      {area && <input type="hidden" name="area" value={area} />}
      <button type="submit" className="sr-only">
        Cari
      </button>
      {daftarArea.length > 0 && (
        <div className="mt-5">
          <p className="text-[0.8125rem] font-semibold text-crimson" id="label-area">
            Area riset
          </p>
          <nav aria-labelledby="label-area" className="mt-2.5 flex flex-wrap gap-2.5">
            <ChipTautan permukaan="terang" href={hrefDenganKueri("/anggota", { q })} aktif={!area}>
              Semua
            </ChipTautan>
            {daftarArea.map((a) => (
              <ChipTautan key={a} permukaan="terang" href={hrefDenganKueri("/anggota", { q, area: a })} aktif={area === a}>
                {a}
              </ChipTautan>
            ))}
          </nav>
        </div>
      )}
    </form>
  );

  const daftar = (
    <section aria-labelledby="judul-hasil">
      <h2 id="judul-hasil" className="eyebrow text-[0.75rem] text-teks-sekunder">
        {total} anggota
      </h2>
      {baris.length === 0 ? (
        <p className="mt-4 text-[1.0625rem] text-tinta-lembut">
          {q || area ? "Tidak ada anggota yang cocok dengan pencarianmu." : "Belum ada anggota di direktori."}
        </p>
      ) : (
        <div role="region" aria-label="Daftar anggota INAPR" tabIndex={0} className="gulir-x mt-3">
          <table className="w-full min-w-[620px] text-left">
            <caption className="sr-only">Daftar anggota INAPR, halaman {halamanMinta}</caption>
            <thead>
              <tr className="font-mono text-[0.75rem] tracking-[0.08em] text-teks-sekunder uppercase">
                <th scope="col" className="w-[36%] pb-2 font-normal">
                  Nama
                </th>
                <th scope="col" className="w-[34%] pb-2 font-normal">
                  Institusi
                </th>
                <th scope="col" className="pb-2 font-normal">
                  Area riset
                </th>
              </tr>
            </thead>
            <tbody>
              {baris.map((a, i) => (
                <tr key={i} className="border-t border-tinta/15">
                  <td className="py-4 pr-4 text-[1.125rem] font-semibold text-tinta">{a.nama}</td>
                  <td className="py-4 pr-4 text-[1rem] text-tinta-lembut">{a.institusi}</td>
                  <td className="py-4 text-[0.9375rem] text-teks-sekunder">{a.areaRiset.join(", ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Pagination
        halaman={Math.min(halamanMinta, totalHalaman)}
        totalHalaman={totalHalaman}
        dasar="/anggota"
        kueri={{ q, area }}
        gaya="bergaris"
        className="mt-6 justify-center"
      />
      <p className="mt-6 text-[0.875rem] text-teks-sekunder">Hanya anggota yang menyetujui tampil di direktori yang muncul di sini.</p>
    </section>
  );

  return (
    <PuzzleStack
      className="mt-8 max-w-[1100px]"
      posisiTonjolan="kiri"
      keping={[
        { kunci: "saring", isi: saring, warna: 1, sudut: "tidak" },
        { kunci: "daftar", isi: daftar, warna: 2, sudut: "kanan-atas" },
      ]}
    />
  );
}

/**
 * Direktori anggota (G4). Hanya nama, institusi, dan area riset anggota aktif yang setuju tampil.
 * Nomor anggota dan tahun bergabung di board sengaja tidak ditampilkan (lihat KEPUTUSAN.md).
 */
export default function HalamanAnggota({ searchParams }: PageProps<"/anggota">) {
  return (
    <div className={KELAS_HALAMAN}>
      <KepalaHalaman eyebrow="Anggota" judul="Direktori anggota" deskripsi="Cari anggota INAPR berdasarkan nama, institusi, atau area riset." />
      <Suspense fallback={<Memuat tinggi="h-[900px]" className="mt-8 max-w-[1100px]" />}>
        <Direktori searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

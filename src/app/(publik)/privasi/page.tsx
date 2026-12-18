import type { Metadata } from "next";
import { Suspense } from "react";
import { KELAS_HALAMAN, KepalaHalaman, kelasChip, Meta } from "@/components/publik";
import { PuzzlePiece } from "@/components/puzzle";
import { ambilPengaturanPublik } from "@/lib/publik/data";
import { formatRupiah } from "@/lib/publik/format";
import { PENGATURAN_AWAL } from "@/lib/pengaturan";
import { PRIVASI } from "@/lib/publik/konten";

export const metadata: Metadata = {
  title: "Privasi dan ketentuan",
  description: "Ringkasan kebijakan privasi, direktori publik, serta biaya dan ketentuan keanggotaan INAPR.",
  alternates: { canonical: "/privasi" },
};

function isiKetentuan(teks: string, biaya: number, bulan: number): string {
  return teks.replace("{biaya}", formatRupiah(biaya)).replace("{bulan}", String(bulan));
}

async function TeksKetentuan({ teks }: { teks: string }) {
  const p = await ambilPengaturanPublik();
  return <>{isiKetentuan(teks, p.biayaKeanggotaan, p.lamaBerlakuBulan)}</>;
}

/** Privasi dan ketentuan (G8). */
export default function HalamanPrivasi() {
  return (
    <div className={KELAS_HALAMAN}>
      <KepalaHalaman
        eyebrow="Dokumen"
        judul="Privasi dan ketentuan"
        deskripsi="Ringkasan yang bisa dibaca dalam dua menit. Teks final menunggu pengurus."
      >
        <nav aria-label="Bagian dokumen" className="mt-7 flex flex-wrap gap-2.5">
          <a href="#kebijakan" className={kelasChip("gelap", true)}>
            Kebijakan privasi
          </a>
          <a href="#ketentuan" className={kelasChip("gelap", false)}>
            Biaya dan ketentuan
          </a>
        </nav>
      </KepalaHalaman>
      <div className="mt-8 grid items-start gap-10 lg:grid-cols-[minmax(0,840px)_400px] lg:gap-[60px]">
        <PuzzlePiece sebagai="article" warna={2} sudut="kiri-atas" kelasIsi="lg:px-[34px]! lg:py-[30px]!">
          <Meta className="text-teks-sekunder">Diperbarui {PRIVASI.diperbarui}</Meta>
          <h2 id="kebijakan" className="mt-1.5 scroll-mt-6 text-[1.75rem] leading-tight font-semibold tracking-[-0.01em] text-tinta lg:text-[2rem]">
            Kebijakan privasi dan ketentuan
          </h2>
          <ol className="mt-5">
            {PRIVASI.bagian.map((b, i) => (
              <li key={b.id} id={b.id} className="scroll-mt-6 border-t border-tinta/15 py-5 last:pb-0">
                <h3 className="text-[1.25rem] font-semibold text-tinta">
                  {i + 1}. {b.judul}
                </h3>
                <p className="mt-1.5 text-[1.0625rem] leading-relaxed text-tinta-lembut">
                  {b.id === "ketentuan" ? (
                    <Suspense
                      fallback={isiKetentuan(b.isi, Number(PENGATURAN_AWAL.biaya_keanggotaan), Number(PENGATURAN_AWAL.lama_berlaku_bulan))}
                    >
                      <TeksKetentuan teks={b.isi} />
                    </Suspense>
                  ) : (
                    b.isi
                  )}
                </p>
              </li>
            ))}
          </ol>
        </PuzzlePiece>
        <PuzzlePiece sebagai="div" warna={1} sudut="kiri-bawah" kelasIsi="lg:px-[24px]! lg:py-[26px]!">
          <nav aria-labelledby="judul-daftar-isi">
            <h2 id="judul-daftar-isi" className="eyebrow text-[0.75rem] text-teks-sekunder">
              Daftar isi
            </h2>
            <ul className="mt-3 border-t border-tinta/15">
              {PRIVASI.bagian.map((b, i) => (
                <li key={b.id} className="border-t border-tinta/15 first:border-t-0">
                  <a
                    href={`#${b.id}`}
                    className={`block py-2.5 text-[1rem] font-medium hover:underline ${i === 0 ? "text-crimson" : "text-tinta"}`}
                  >
                    {b.judul}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </PuzzlePiece>
      </div>
    </div>
  );
}

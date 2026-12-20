import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AngkaHitung } from "@/components/gerak";
import { FotoPlaceholder, JudulKeping, KELAS_HALAMAN, KELAS_TAUTAN_GARIS, KepalaHalaman, TautanNilai } from "@/components/publik";
import { PuzzlePiece, PuzzleStack } from "@/components/puzzle";
import { TombolTautan } from "@/components/ui/tombol";
import { ambilPengaturanPublik, statistikTentang } from "@/lib/publik/data";
import { formatRupiah } from "@/lib/publik/format";
import { AREA_RISET, DOKUMEN, MISI, PENGURUS, PROFIL, VISI } from "@/lib/publik/konten";
import { DESKRIPSI_ORGANISASI } from "@/lib/navigasi";

export const metadata: Metadata = {
  title: "Tentang",
  description: `${DESKRIPSI_ORGANISASI} Profil, visi dan misi, area riset, dan struktur pengurus INAPR.`,
  alternates: { canonical: "/tentang" },
};

/** `hitung`: angka menghitung naik saat masuk layar (hanya untuk jumlah, bukan tahun). */
function Angka({ nilai, label, hitung }: { nilai: string; label: string; hitung?: boolean }) {
  return (
    <div>
      <p className="text-[2.75rem] leading-none font-semibold tracking-[-0.03em] text-crimson">
        {hitung ? <AngkaHitung nilai={nilai} /> : nilai}
      </p>
      <p className="mt-2 text-[0.8125rem] text-teks-sekunder">{label}</p>
    </div>
  );
}

async function AngkaDb() {
  const s = await statistikTentang();
  return (
    <>
      <Angka nilai={String(s.anggotaAktif)} label="Anggota terdaftar" hitung />
      <Angka nilai={String(s.kegiatanSelesai)} label="Kegiatan terselenggara" hitung />
    </>
  );
}

async function BiayaDb() {
  const p = await ambilPengaturanPublik();
  return <>{formatRupiah(p.biayaKeanggotaan)}</>;
}

const profil = (
  <section id="sejarah" aria-labelledby="judul-profil" className="scroll-mt-6">
    <JudulKeping eyebrow="Profil" judul={PROFIL.judul} id="judul-profil" />
    <p className="mt-3 text-[1.0625rem] leading-relaxed text-tinta-lembut">{PROFIL.isi}</p>
    <div className="mt-7 grid grid-cols-3 gap-6">
      <Angka nilai={PROFIL.tahunIapr} label="Disetujui sebagai anggota IAPR" />
      <Suspense fallback={<><Angka nilai="…" label="Anggota terdaftar" /><Angka nilai="…" label="Kegiatan terselenggara" /></>}>
        <AngkaDb />
      </Suspense>
    </div>
  </section>
);

const visiMisi = (
  <section id="visi-misi" aria-labelledby="judul-visi" className="scroll-mt-6">
    <JudulKeping eyebrow="Visi dan misi" judul="Arah INAPR" id="judul-visi" />
    <p className="mt-3 text-[1.0625rem] text-tinta-lembut">{VISI}</p>
    <ol className="mt-3 list-decimal space-y-1 pl-6 text-[1.0625rem] text-tinta-lembut">
      {MISI.map((m, i) => (
        <li key={i}>{m}</li>
      ))}
    </ol>
  </section>
);

const bidang = (
  <section id="bidang" aria-labelledby="judul-bidang" className="scroll-mt-6">
    <JudulKeping eyebrow="Bidang" judul="Area riset yang kami kenal" id="judul-bidang" />
    <ul className="mt-4 flex flex-wrap gap-2.5">
      {AREA_RISET.map((a) => (
        <li key={a}>
          <Link
            href={`/anggota?area=${encodeURIComponent(a)}`}
            className="inline-flex min-h-11 items-center rounded-full border-2 border-crimson px-5 text-[0.9375rem] font-semibold text-tinta hover:bg-crimson/[0.07]"
          >
            {a}
          </Link>
        </li>
      ))}
    </ul>
  </section>
);

const pengurus = (
  <section id="pengurus" aria-labelledby="judul-pengurus" className="scroll-mt-6">
    <JudulKeping eyebrow="Struktur pengurus" judul="Orang-orang di balik INAPR" id="judul-pengurus" />
    {PENGURUS.map((baris, i) => (
      <ul key={i} className={i === 0 ? "mt-4 grid grid-cols-2 gap-6 sm:grid-cols-4" : "mt-7 grid grid-cols-2 gap-6"}>
        {baris.map((o, j) => (
          <li key={j}>
            <FotoPlaceholder className="h-[140px] w-[120px]" />
            <p className="mt-3 text-[1.0625rem] font-semibold text-tinta">{o.nama}</p>
            <p className="mt-0.5 text-[0.875rem] text-teks-sekunder">{o.jabatan}</p>
          </li>
        ))}
      </ul>
    ))}
  </section>
);

/** Tentang (G1). */
export default function HalamanTentang() {
  return (
    <div className={KELAS_HALAMAN}>
      <KepalaHalaman eyebrow="Tentang" judul="Satu keping dari jaringan global." deskripsi={DESKRIPSI_ORGANISASI} />
      <div className="mt-8 grid items-start gap-10 lg:grid-cols-[minmax(0,820px)_400px] lg:gap-[60px]">
        <PuzzleStack
          posisiTonjolan="kiri"
          keping={[
            { kunci: "profil", isi: profil, sudut: "tidak", warna: 1 },
            { kunci: "visi", isi: visiMisi, sudut: "kanan-atas", warna: 2, tonjolan: "kanan" },
            { kunci: "bidang", isi: bidang, sudut: "kanan-bawah", warna: 2 },
            { kunci: "pengurus", isi: pengurus, sudut: "kiri-bawah", warna: 3 },
          ]}
        />
        <div className="flex flex-col gap-8">
          <PuzzlePiece warna={1} sudut="kanan-atas" kelasIsi="lg:px-[30px]! lg:py-[28px]!">
            <section id="anggaran-dasar" aria-labelledby="judul-dokumen" className="scroll-mt-6">
              <JudulKeping eyebrow="Dokumen" judul="Unduh" id="judul-dokumen" sebagai="h2" />
              <ul className="mt-4 border-t border-tinta/15">
                {DOKUMEN.map((d) => (
                  <li key={d.judul} className="flex items-center justify-between gap-4 border-b border-tinta/15 py-3.5 last:border-b-0">
                    <span className="text-[1rem] text-tinta">{d.judul}</span>
                    <TautanNilai nilai={d.berkas} className={`${KELAS_TAUTAN_GARIS} text-[0.875rem] text-crimson`}>
                      PDF<span className="sr-only"> {d.judul}</span>
                    </TautanNilai>
                  </li>
                ))}
              </ul>
            </section>
          </PuzzlePiece>
          <PuzzlePiece warna={2} sudut="kanan-bawah" kelasIsi="lg:px-[30px]! lg:py-[28px]!">
            <JudulKeping eyebrow="Bergabung" judul="Jadi bagian dari INAPR" />
            <p className="mt-3 text-[1rem] text-tinta-lembut">
              Biaya keanggotaan{" "}
              <Suspense fallback="…">
                <BiayaDb />
              </Suspense>{" "}
              per tahun.
            </p>
            <TombolTautan href="/daftar" ukuran="kecil" className="mt-5 px-7">
              Daftar anggota
            </TombolTautan>
          </PuzzlePiece>
        </div>
      </div>
    </div>
  );
}

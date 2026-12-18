import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  FotoPlaceholder,
  GambarKonten,
  JudulKeping,
  KELAS_HALAMAN,
  KELAS_TAUTAN_GARIS,
  Memuat,
  Remah,
  TautanNilai,
} from "@/components/publik";
import { PuzzlePiece, PuzzleStack, type DataKeping } from "@/components/puzzle";
import { TombolTautan } from "@/components/ui/tombol";
import { kegiatanDenganSlug, type KegiatanDetail } from "@/lib/publik/data";
import { bagianTanggal, formatJam, formatTanggal } from "@/lib/publik/format";
import { IsiKaya } from "@/components/publik/teks-kaya";
import { teksPolos, uraiIsi } from "@/lib/publik/isi";
import { LABEL_JENIS_KEGIATAN, statusPendaftaranKegiatan } from "@/lib/publik/kegiatan";
import { jenisTautan, tempatPublik } from "@/lib/publik/tautan";

export async function generateMetadata({ params }: PageProps<"/kegiatan/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const k = await kegiatanDenganSlug(slug);
  if (!k) return { title: "Kegiatan tidak ditemukan", robots: { index: false } };
  const pertama = uraiIsi(k.deskripsi).find((b) => b.jenis === "paragraf");
  const pembuka = pertama?.jenis === "paragraf" ? teksPolos(pertama.teks) : undefined;
  return {
    title: k.judul,
    description: pembuka ?? `${LABEL_JENIS_KEGIATAN[k.jenis]} INAPR, ${formatTanggal(k.mulai)}.`,
    alternates: { canonical: `/kegiatan/${k.slug}` },
    openGraph: { type: "website", title: k.judul },
  };
}

function Fakta({ label, nilai }: { label: string; nilai: string }) {
  return (
    // Mobile (K2): baris label | nilai bergaris; mulai sm: label kecil di atas nilai (G3).
    <div className="grid grid-cols-[92px_minmax(0,1fr)] items-baseline gap-3 border-t border-tinta/15 py-2.5 sm:block sm:border-0 sm:py-0">
      <dt className="text-[1rem] text-tinta-lembut sm:eyebrow sm:text-[0.75rem] sm:text-teks-sekunder">{label}</dt>
      <dd className="text-[1rem] font-semibold text-tinta sm:mt-1 sm:text-[1.125rem] sm:font-normal">{nilai}</dd>
    </div>
  );
}

function Utama({ k }: { k: KegiatanDetail }) {
  const t = bagianTanggal(k.mulai);
  const tempat = tempatPublik(k.lokasiAtauTautan);
  return (
    <>
      <GambarKonten
        path={k.gambarPath}
        alt={`Poster ${k.judul}`}
        placeholder="Poster kegiatan"
        lebar={744}
        tinggi={240}
        sizes="(min-width: 1024px) 744px, 100vw"
        prioritas
        nada="crimson"
        className="rounded-tl-[12px] rounded-tr-[12px] rounded-br-[28px] rounded-bl-[12px]"
      />
      <div className="mt-7">
        <JudulKeping eyebrow={LABEL_JENIS_KEGIATAN[k.jenis]} judul={k.judul} sebagai="h1" besar />
      </div>
      <dl className="mt-5 grid border-b border-tinta/15 sm:grid-cols-3 sm:gap-x-6 sm:gap-y-5 sm:border-0">
        <Fakta label="Tanggal" nilai={`${t.tgl} ${t.bulan} ${t.tahun}`} />
        <Fakta label="Waktu" nilai={formatJam(k.mulai, k.selesai)} />
        {tempat && <Fakta label="Tempat" nilai={tempat} />}
        {k.biaya && <Fakta label="Biaya" nilai={k.biaya} />}
      </dl>
    </>
  );
}

function Sisi({ k }: { k: KegiatanDetail }) {
  const status = statusPendaftaranKegiatan(k, k.jumlahPendaftar, new Date());
  const judul = {
    dibuka: "Pendaftaran dibuka",
    penuh: "Kuota penuh",
    ditutup: "Pendaftaran ditutup",
    selesai: "Kegiatan selesai",
  }[status];
  const batas = k.pendaftaranDitutup ? bagianTanggal(k.pendaftaranDitutup) : null;
  const materi = jenisTautan(k.tautanMateri);
  return (
    <div className="flex flex-col gap-8">
      <PuzzlePiece warna={1} sudut="kanan-bawah" kelasIsi="lg:px-[30px]! lg:py-[30px]!">
        <JudulKeping eyebrow="Pendaftaran" judul={judul} />
        {status === "dibuka" && batas && (
          <p className="mt-1.5 text-[0.9375rem] text-teks-sekunder">
            Ditutup {batas.tgl} {batas.bulan}
          </p>
        )}
        {status === "penuh" && <p className="mt-1.5 text-[0.9375rem] text-teks-sekunder">Kuota peserta sudah terisi.</p>}
        {status === "dibuka" && (
          <TombolTautan href={`/kegiatan/${k.slug}/daftar`} ukuran="kecil" lebarPenuh className="mt-5">
            Daftar {LABEL_JENIS_KEGIATAN[k.jenis].toLowerCase()}
          </TombolTautan>
        )}
        <div className="mt-5 border-t border-tinta/15 pt-4 text-[0.9375rem] leading-relaxed text-tinta-lembut">
          <p>
            <strong className="font-semibold text-tinta">Terbuka untuk umum.</strong>
            {k.sertifikatAktif && " Sertifikat hanya untuk anggota INAPR yang hadir."}
          </p>
          <Link href="/daftar" className={`${KELAS_TAUTAN_GARIS} mt-3 text-[1rem] text-crimson`}>
            Belum jadi anggota? Daftar
          </Link>
        </div>
      </PuzzlePiece>
      <PuzzlePiece warna={3} sudut="kiri-atas" kelasIsi="lg:px-[30px]! lg:py-[28px]!">
        <section id="materi" aria-labelledby="judul-materi" className="scroll-mt-6">
          <JudulKeping eyebrow="Setelah kegiatan" judul="Materi dan rekaman" id="judul-materi" />
          {status === "selesai" && materi.jenis !== "kosong" ? (
            <TautanNilai nilai={k.tautanMateri} className={`${KELAS_TAUTAN_GARIS} mt-3 text-[1rem] text-crimson`}>
              Buka materi dan rekaman
            </TautanNilai>
          ) : (
            <p className="mt-2 text-[1rem] text-tinta-lembut">
              {status === "selesai" ? "Materi dan rekaman belum diunggah." : "Tersedia setelah kegiatan selesai."}
            </p>
          )}
        </section>
      </PuzzlePiece>
    </div>
  );
}

async function DetailKegiatan({ params }: { params: PageProps<"/kegiatan/[slug]">["params"] }) {
  const { slug } = await params;
  const k = await kegiatanDenganSlug(slug);
  if (!k) notFound();

  const blok = uraiIsi(k.deskripsi);
  const keping: DataKeping[] = [{ kunci: "utama", isi: <Utama k={k} />, warna: 1, sudut: "kiri-atas" }];
  if (blok.length > 0) {
    keping.push({
      kunci: "tentang",
      warna: 2,
      sudut: "kanan-atas",
      isi: (
        <section aria-labelledby="judul-tentang">
          <JudulKeping eyebrow="Tentang kegiatan" judul="Yang akan dibahas" id="judul-tentang" />
          <IsiKaya teks={k.deskripsi} className="mt-3 text-[1.0625rem] leading-relaxed text-tinta-lembut" />
        </section>
      ),
    });
  }
  if (k.pembicara && k.pembicara.length > 0) {
    keping.push({
      kunci: "pembicara",
      warna: 3,
      sudut: "kanan-bawah",
      isi: (
        <section aria-labelledby="judul-pembicara">
          <JudulKeping eyebrow="Pembicara" judul="Narasumber" id="judul-pembicara" />
          <ul className="mt-4 grid gap-5 sm:grid-cols-2">
            {k.pembicara.map((p, i) => (
              <li key={i} className="flex items-center gap-4">
                <FotoPlaceholder className="h-[104px] w-[90px] shrink-0" />
                <div>
                  <p className="text-[1.25rem] font-semibold text-tinta">{p.nama}</p>
                  {p.jabatan && <p className="text-[0.9375rem] text-teks-sekunder">{p.jabatan}</p>}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ),
    });
  }

  return (
    <>
      <Remah
        jejak={[
          { label: "Kegiatan", href: "/kegiatan" },
          { label: LABEL_JENIS_KEGIATAN[k.jenis], href: `/kegiatan?jenis=${k.jenis}` },
          { label: k.judul },
        ]}
      />
      <div className="mt-5 grid items-start gap-10 lg:grid-cols-[minmax(0,820px)_400px] lg:gap-[60px]">
        <PuzzleStack keping={keping} posisiTonjolan="bergantian" />
        <Sisi k={k} />
      </div>
      <BilahDaftar k={k} />
    </>
  );
}

/**
 * K2 "Bilah daftar menempel di bawah layar pada detail kegiatan": hanya di bawah lg dan hanya saat pendaftaran
 * dibuka. `sticky` (bukan fixed) supaya bilah berhenti di akhir isi dan tidak menutupi footer.
 */
function BilahDaftar({ k }: { k: KegiatanDetail }) {
  if (statusPendaftaranKegiatan(k, k.jumlahPendaftar, new Date()) !== "dibuka") return null;
  const batas = k.pendaftaranDitutup ? bagianTanggal(k.pendaftaranDitutup) : null;
  return (
    <div className="sticky bottom-0 z-30 -mx-[var(--tepi-halaman)] mt-10 -mb-16 border-t border-tinta/10 bg-putih-dingin pb-[env(safe-area-inset-bottom)] text-tinta shadow-[0_-6px_18px_rgb(42_20_32_/_0.18)] lg:hidden">
        <div className="flex min-h-[76px] items-center justify-between gap-4 px-[var(--tepi-halaman)] py-3">
          <div className="min-w-0">
            <p className="eyebrow text-[0.75rem] text-crimson">Pendaftaran dibuka</p>
            {batas && (
              <p className="text-[0.9375rem] text-tinta-lembut">
                Ditutup {batas.tgl} {batas.bulan}
              </p>
            )}
          </div>
          <TombolTautan href={`/kegiatan/${k.slug}/daftar`} ukuran="kecil" className="shrink-0">
            Daftar {LABEL_JENIS_KEGIATAN[k.jenis].toLowerCase()}
          </TombolTautan>
        </div>
    </div>
  );
}

/** Detail kegiatan (G3). */
export default function HalamanDetailKegiatan({ params }: PageProps<"/kegiatan/[slug]">) {
  return (
    <div className={KELAS_HALAMAN}>
      <Suspense fallback={<Memuat tinggi="h-[900px]" className="mt-12" />}>
        <DetailKegiatan params={params} />
      </Suspense>
    </div>
  );
}

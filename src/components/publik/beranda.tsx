// Bagian-bagian Beranda (P3) dan keadaan tanpa acara (E1). Data diambil di src/app/(publik)/page.tsx.
import Link from "next/link";
import type { ReactNode } from "react";
import { cn } from "@/lib/cn";
import type { AnggotaPublik, BeritaRingkas, KegiatanRingkas, PublikasiRingkas } from "@/lib/publik/data";
import { bagianTanggal, formatJam, formatRupiah } from "@/lib/publik/format";
import { LABEL_JENIS_KEGIATAN } from "@/lib/publik/kegiatan";
import { BIDANG_KAJIAN, langkahDaftar, TENTANG_RINGKAS } from "@/lib/publik/konten";
import { LABEL_JENIS_PUBLIKASI, LABEL_KATEGORI_BERITA } from "@/lib/publik/label";
import { tempatPublik } from "@/lib/publik/tautan";
import { masuk } from "./hero";
import { Meta, TautanPanah } from "./index";

/** Tombol bersudut hampir siku khas beranda (Mulai daftar, Cari, Buka arsip, Lihat detail). */
const TOMBOL_SIKU = "inline-flex min-h-12 items-center justify-center gap-2 rounded-[2px] px-7 text-[1rem] font-semibold gerak-tombol";

/** Baris dua kolom: label bernomor di kiri (230px pada 1440), isi di kanan. */
export function BagianBernomor({
  id,
  nomor,
  label,
  children,
  className,
}: {
  id?: string;
  nomor?: string;
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section id={id} aria-label={label} data-muncul="" className={cn("wadah grid gap-y-5 lg:grid-cols-[230px_minmax(0,1fr)]", className)}>
      <p className="eyebrow pt-1 text-teks-terang">
        {nomor && <span className="block">{nomor}</span>}
        {label}
      </p>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Hero (kartu acara, E1)
// ---------------------------------------------------------------------------------------------------------------

function ringkasAcara(k: KegiatanRingkas): string {
  const pembicara = k.pembicara?.map((p) => p.nama).filter(Boolean).join(", ");
  return [pembicara, tempatPublik(k.lokasiAtauTautan), formatJam(k.mulai, k.selesai)].filter(Boolean).join(" · ");
}

/** E1 A: acara berikutnya, E1 B: acara terakhir. Keadaan C (belum pernah ada acara) tidak menampilkan kartu. */
export function KartuHero({ acara, mode }: { acara: KegiatanRingkas; mode: "berikutnya" | "terakhir" }) {
  const t = bagianTanggal(acara.mulai);
  const berikutnya = mode === "berikutnya";
  const animasi = masuk(200);
  return (
    <article
      data-kartu-hero={mode}
      className={cn(
        "rounded-[18px] bg-rose-muda p-[22px] text-tinta lg:w-[400px] lg:rounded-none lg:bg-transparent lg:p-0 lg:text-teks-terang",
        animasi.className,
      )}
      style={animasi.style}
    >
      <div className="flex items-baseline justify-between gap-4 lg:border-b-2 lg:border-teks-terang lg:pb-2.5">
        <p className={cn("eyebrow", berikutnya && "flex items-center gap-2")}>
          {berikutnya && <span className="titik-denyut" aria-hidden="true" data-denyut />}
          {berikutnya ? "Acara berikutnya" : "Acara terakhir"}
        </p>
        <p className="eyebrow hidden lg:block">{berikutnya ? `${t.tgl} ${t.bulanPendek}` : "Selesai"}</p>
      </div>
      <h2 className="mt-2 text-[1.5rem] leading-[1.2] font-semibold tracking-[-0.01em] lg:mt-3 lg:text-[2rem] lg:leading-[1.15]">{acara.judul}</h2>
      <p className="mt-2 text-[0.9375rem] leading-relaxed lg:mt-2.5 lg:text-[1rem]">
        {berikutnya
          ? ringkasAcara(acara)
          : `${t.tgl} ${t.bulan} ${t.tahun}${tempatPublik(acara.lokasiAtauTautan) ? ` · ${tempatPublik(acara.lokasiAtauTautan)}` : ""}. Rekaman dan materi ada di arsip.`}
      </p>
      <Link
        href={berikutnya ? `/kegiatan/${acara.slug}` : "/kegiatan#sebelumnya"}
        className="mt-5 inline-flex min-h-12 items-center justify-center rounded-full bg-tinta px-7 text-[1rem] font-semibold text-rose-muda gerak-tombol hover:bg-crimson-tua lg:mt-3.5 lg:rounded-[2px] lg:border-2 lg:border-teks-terang lg:bg-transparent lg:px-[28px] lg:text-teks-terang lg:hover:bg-rose/10"
      >
        {berikutnya ? "Lihat detail" : "Buka arsip"}&nbsp;
        <span aria-hidden="true">+</span>
      </Link>
    </article>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Tentang dan bidang kajian
// ---------------------------------------------------------------------------------------------------------------

export function BagianTentang() {
  return (
    <BagianBernomor label="Tentang INAPR" className="pt-12 lg:pt-[52px]">
      <p className="max-w-[730px] text-[1.5rem] leading-[1.42] font-medium tracking-[-0.005em] text-teks-terang lg:text-[1.875rem]">
        {TENTANG_RINGKAS}
      </p>
      <TautanPanah href="/tentang" className="mt-6 border-b-2 border-teks-terang pb-0.5 text-[1rem] text-teks-terang hover:no-underline">
        Selengkapnya tentang INAPR
      </TautanPanah>
    </BagianBernomor>
  );
}

export function BagianBidang({ nomor }: { nomor: string }) {
  return (
    <BagianBernomor nomor={nomor} label="Bidang kajian" className="mt-20 lg:mt-[100px]">
      <ul className="border-t border-rose/25 text-teks-terang">
        {BIDANG_KAJIAN.map((b, i) => (
          <li key={b.judul} className="border-b border-rose/25">
            <Link
              href="/tentang#bidang"
              className="group grid grid-cols-[32px_minmax(0,1fr)_20px] items-center gap-x-3 py-4 lg:min-h-[79px] lg:grid-cols-[56px_minmax(0,422px)_minmax(0,1fr)_24px] lg:gap-x-0"
            >
              <span className="font-mono text-[0.75rem] text-teks-terang-lembut" aria-hidden="true">
                {String.fromCharCode(97 + i)}
              </span>
              <span className="text-[1.25rem] font-semibold group-hover:underline lg:text-[1.5rem]">{b.judul}</span>
              <span className="col-start-2 text-[0.9375rem] leading-snug text-teks-terang-lembut lg:col-start-auto lg:pr-6">
                {b.keterangan}
              </span>
              <span aria-hidden="true" className="col-start-3 row-start-1 text-right lg:col-start-auto lg:row-start-auto">
                →
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </BagianBernomor>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Acara berikutnya (P3, E1)
// ---------------------------------------------------------------------------------------------------------------

function KepalaBagianLebar({ id, nomor, judul, aksi }: { id: string; nomor: string; judul: string; aksi?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
      <div>
        <p className="eyebrow text-teks-terang">{nomor}</p>
        <h2 id={id} className="mt-1 text-[2rem] leading-tight font-semibold tracking-[-0.015em] text-teks-terang lg:text-[2.5rem]">{judul}</h2>
      </div>
      {aksi}
    </div>
  );
}

function KartuAcara({ acara, redup }: { acara: KegiatanRingkas; redup?: boolean }) {
  const t = bagianTanggal(acara.mulai);
  return (
    <li
      className={cn(
        "flex min-h-[200px] flex-col border border-rose/30 bg-rose/[0.08] p-[22px] text-teks-terang lg:min-h-[245px]",
        redup && "opacity-60",
      )}
    >
      <p className="eyebrow">{redup ? "Selesai" : LABEL_JENIS_KEGIATAN[acara.jenis]}</p>
      <p className="mt-2 text-[2.5rem] leading-none font-semibold tracking-[-0.02em]">{t.tgl}</p>
      <p className="mt-1.5 font-mono text-[0.75rem] tracking-[0.06em] uppercase text-teks-terang-lembut">
        {t.bulan} {t.tahun}
        {!redup && <> · {formatJam(acara.mulai, acara.selesai)}</>}
      </p>
      <h3 className="mt-3.5 text-[1.125rem] leading-snug font-semibold">{acara.judul}</h3>
      {!redup && (
        <Link
          href={`/kegiatan/${acara.slug}`}
          className="mt-auto self-start border-b-2 border-teks-terang pt-6 pb-0.5 text-[0.9375rem] font-semibold hover:border-transparent"
          aria-label={`Detail dan daftar: ${acara.judul}`}
        >
          Detail dan daftar
        </Link>
      )}
    </li>
  );
}

export function BagianAcara({
  nomor,
  mendatang,
  lalu,
}: {
  nomor: string;
  mendatang: KegiatanRingkas[];
  lalu: KegiatanRingkas[];
}) {
  const semua = (
    <TautanPanah href="/kegiatan" className="text-[1rem] text-teks-terang">
      Semua acara dan arsip
    </TautanPanah>
  );
  return (
    <section aria-labelledby="judul-acara" data-muncul="" className="wadah mt-20 lg:mt-[72px]">
      <KepalaBagianLebar id="judul-acara" nomor={nomor} judul="Acara berikutnya" aksi={semua} />
      {mendatang.length > 0 ? (
        <ul className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {mendatang.map((k) => (
            <KartuAcara key={k.slug} acara={k} />
          ))}
        </ul>
      ) : (
        <>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-6 border border-dashed border-rose/50 px-7 py-7 text-teks-terang">
            <div>
              <p className="text-[1.375rem] font-semibold">Belum ada acara terjadwal.</p>
              <p className="mt-1.5 text-[1rem] text-teks-terang-lembut">
                Acara yang sudah lewat tetap bisa dibuka di arsip: rekaman, slide, dan materi.
              </p>
            </div>
            <Link href="/kegiatan#sebelumnya" className={cn(TOMBOL_SIKU, "bg-rose text-tinta hover:bg-rose-muda")}>
              Buka arsip
            </Link>
          </div>
          {lalu.length > 0 && (
            <ul className="mt-4 grid gap-4 sm:grid-cols-2">
              {lalu.map((k) => (
                <KartuAcara key={k.slug} acara={k} redup />
              ))}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Direktori singkat
// ---------------------------------------------------------------------------------------------------------------

export function BagianDirektori({ nomor, anggota }: { nomor: string; anggota: AnggotaPublik[] }) {
  return (
    <BagianBernomor nomor={nomor} label="Direktori anggota" className="mt-20 lg:mt-[112px]">
      <h2 className="text-[2rem] leading-tight font-semibold tracking-[-0.015em] text-teks-terang lg:text-[2.5rem]">
        Siapa saja yang sudah bergabung
      </h2>
      <p className="mt-2 text-[1rem] text-teks-terang-lembut">
        Cari berdasarkan nama, institusi, atau area riset. Sepuluh yang terbaru ada di bawah.
      </p>
      <form action="/anggota" method="get" role="search" className="mt-5 flex">
        <label htmlFor="cari-beranda" className="sr-only">
          Nama atau institusi
        </label>
        <input
          id="cari-beranda"
          name="q"
          type="search"
          maxLength={100}
          placeholder="Nama atau institusi"
          className="h-[52px] min-w-0 flex-1 border border-r-0 border-rose/60 bg-rose/10 px-3 text-[1rem] text-teks-terang placeholder:text-teks-terang-lembut"
        />
        <button type="submit" className="h-[52px] rounded-[2px] bg-rose px-7 text-[1rem] font-semibold text-tinta gerak-tombol hover:bg-rose-muda">
          Cari
        </button>
      </form>
      <TabelAnggota anggota={anggota} className="mt-6" />
      <TautanPanah href="/anggota" className="mt-6 text-[1rem] text-teks-terang">
        Buka direktori lengkap
      </TautanPanah>
    </BagianBernomor>
  );
}

function TabelAnggota({ anggota, className }: { anggota: AnggotaPublik[]; className?: string }) {
  if (anggota.length === 0) {
    return <p className={cn("text-[1rem] text-teks-terang-lembut", className)}>Belum ada anggota di direktori.</p>;
  }
  return (
    <div role="region" aria-label="Sepuluh anggota terbaru" tabIndex={0} className={cn("gulir-x", className)}>
      <table className="w-full min-w-[560px] text-left text-teks-terang">
        <caption className="sr-only">Sepuluh anggota terbaru</caption>
        <thead>
          <tr className="border-b border-rose/60 font-mono text-[0.75rem] tracking-[0.08em] text-teks-terang-lembut uppercase">
            <th scope="col" className="w-[38%] py-2 pr-4 font-normal">
              Nama
            </th>
            <th scope="col" className="w-[34%] py-2 pr-4 font-normal">
              Institusi
            </th>
            <th scope="col" className="py-2 font-normal">
              Area riset
            </th>
          </tr>
        </thead>
        <tbody>
          {anggota.map((a, i) => (
            <tr key={i} className="border-b border-rose/20 text-[0.9375rem]">
              <td className="py-2.5 pr-4">{a.nama}</td>
              <td className="py-2.5 pr-4">{a.institusi}</td>
              <td className="py-2.5 text-teks-terang-lembut">{a.areaRiset.join(", ")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Keanggotaan
// ---------------------------------------------------------------------------------------------------------------

export function BagianKeanggotaan({ nomor, biaya, batasUnggahByte }: { nomor: string; biaya: number; batasUnggahByte: number }) {
  return (
    <section aria-labelledby="judul-keanggotaan" data-muncul="" className="wadah mt-20 lg:mt-[110px]">
      <div className="grid gap-10 bg-rose px-6 py-10 text-tinta sm:px-10 lg:grid-cols-2 lg:gap-16 lg:px-14 lg:py-[60px]">
        <div>
          <p className="eyebrow text-teks-sekunder">{nomor} · Keanggotaan</p>
          <h2 id="judul-keanggotaan" className="mt-3 text-[4rem] leading-[0.95] font-semibold tracking-[-0.045em] lg:text-[6rem]">
            {formatRupiah(biaya)}
          </h2>
          <p className="mt-5 max-w-[22rem] text-[1.0625rem] leading-relaxed">
            Biaya keanggotaan per tahun. Setelah pengurus memeriksa bukti pembayaranmu, nomor anggota, kartu, dan surat
            sambutan dikirim ke emailmu. Kalau kamu setuju, namamu juga masuk direktori.
          </p>
          <Link href="/daftar" className={cn(TOMBOL_SIKU, "mt-7 bg-tinta text-rose-muda hover:bg-crimson-tua")}>
            Mulai daftar
          </Link>
        </div>
        <ol className="self-start border-t border-tinta/20">
          {langkahDaftar(batasUnggahByte).map((l, i) => (
            <li key={l.judul} className="grid grid-cols-[44px_1fr] border-b border-tinta/20 py-5">
              <span className="text-[1rem] text-teks-sekunder">{i + 1}</span>
              <span>
                <span className="block text-[1.0625rem] font-semibold">{l.judul}</span>
                <span className="mt-0.5 block text-[0.9375rem] text-teks-sekunder">{l.keterangan}</span>
              </span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Berita dan publikasi
// ---------------------------------------------------------------------------------------------------------------

export function BagianBeritaPublikasi({
  nomor,
  berita,
  publikasi,
}: {
  nomor: string;
  berita: BeritaRingkas[];
  publikasi: PublikasiRingkas[];
}) {
  return (
    <section
      aria-label="Berita dan publikasi"
      data-muncul=""
      className="wadah mt-20 grid gap-y-8 lg:mt-[104px] lg:grid-cols-[230px_minmax(0,1fr)_424px] lg:gap-x-11"
    >
      <p className="eyebrow pt-1 text-teks-terang">
        <span className="block">{nomor}</span>
        Berita dan publikasi
      </p>
      <div className="border-t border-rose/25 text-teks-terang">
        <h2 className="sr-only">Berita terbaru</h2>
        {berita.length === 0 ? (
          <p className="py-4 text-teks-terang-lembut">Belum ada berita.</p>
        ) : (
          <ul>
            {berita.map((b) => {
              const t = b.terbitPada ? bagianTanggal(b.terbitPada) : null;
              return (
                <li key={b.slug} className="border-b border-rose/25 py-4">
                  <Meta className="text-teks-terang-lembut">
                    {t && `${t.tgl} ${t.bulanPendek} ${t.tahun} · `}
                    <span className="normal-case tracking-normal">{LABEL_KATEGORI_BERITA[b.kategori]}</span>
                  </Meta>
                  <h3 className="mt-1 text-[1.25rem] leading-snug font-semibold">
                    <Link href={`/berita/${b.slug}`} className="sentuh hover:underline">
                      {b.judul}
                    </Link>
                  </h3>
                </li>
              );
            })}
          </ul>
        )}
        <div className="border-b border-rose/25 pt-6 pb-16">
          <TautanPanah href="/berita" className="text-[1rem]">
            Semua berita
          </TautanPanah>
        </div>
      </div>
      <div className="text-teks-terang">
        <h2 className="eyebrow border-b border-rose/25 pb-4">Publikasi terbaru</h2>
        {publikasi.length === 0 && <p className="border-b border-rose/25 py-4 text-teks-terang-lembut">Belum ada publikasi.</p>}
        <ul>
          {publikasi.map((p, i) => (
            <li key={`${p.judul}-${i}`} className="border-b border-rose/25 py-4">
              <Meta className="text-teks-terang-lembut">
                {p.tahun} · <span className="normal-case tracking-normal">{LABEL_JENIS_PUBLIKASI[p.jenis]}</span>
              </Meta>
              <h3 className="mt-1 text-[1rem] leading-snug font-semibold">{p.judul}</h3>
              <p className="text-[0.875rem] text-teks-terang-lembut">{p.penulis}</p>
            </li>
          ))}
        </ul>
        <div className="border-b border-rose/25 py-6">
          <TautanPanah href="/publikasi" className="text-[1rem]">
            Semua publikasi
          </TautanPanah>
        </div>
      </div>
    </section>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FilterPil, KepalaUrut, KotakCari, NamaDua, PilStatus, Statistik, TabelKartu, type KolomKartu } from "@/components/admin";
import { KELAS_TOMBOL_CRIMSON, KELAS_TOMBOL_GARIS } from "@/components/admin/kelas";
import { Pagination } from "@/components/ui/pagination";
import {
  ARAH_AWAL,
  bacaKueriAnggota,
  FILTER_ANGGOTA,
  STATUS_ANGGOTA_TAMPIL,
  UKURAN_HALAMAN_ADMIN,
  type FilterAnggota,
  type UrutAnggota,
} from "@/lib/admin/aturan";
import { daftarAnggota, type BarisAnggota } from "@/lib/admin/data";
import { formatTanggalKalender } from "@/lib/publik/format";
import { hrefDenganKueri, nomorHalaman, satu, type SearchParams } from "@/lib/publik/parameter";
import { KepalaAdmin, PanelAdmin } from "../panel";
import { MemuatAdmin } from "@/components/admin/memuat";

export const metadata: Metadata = { title: "Anggota", robots: { index: false, follow: false } };

const LABEL_FILTER: Record<FilterAnggota, string> = {
  semua: "Semua",
  aktif: "Aktif",
  segera_berakhir: "Segera berakhir",
  kedaluwarsa: "Kedaluwarsa",
};

const AKSEN = { aktif: "sukses", segera_berakhir: "peringatan", kedaluwarsa: "bahaya" } as const;

async function Isi({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const k = bacaKueriAnggota(sp);
  const halaman = nomorHalaman(satu(sp, "halaman"));
  const { baris, total, statistik, ambangHari } = await daftarAnggota({ ...k, halaman, ukuran: UKURAN_HALAMAN_ADMIN });
  const totalHalaman = Math.max(1, Math.ceil(total / UKURAN_HALAMAN_ADMIN));

  // Kueri yang dipertahankan saat berpindah filter/urutan/halaman.
  const dasar = { q: k.q, status: k.filter === "semua" ? undefined : k.filter, urut: k.urutUrl, arah: k.urutUrl ? k.arah : undefined };
  const hrefUrut = (u: UrutAnggota) => {
    const arah = k.urut === u ? (k.arah === "naik" ? "turun" : "naik") : ARAH_AWAL[u];
    return hrefDenganKueri("/admin/anggota", { ...dasar, urut: u, arah });
  };
  const kepala = (u: UrutAnggota, label: string) => <KepalaUrut label={label} href={hrefUrut(u)} aktif={k.urut === u} arah={k.arah} />;
  const persen = statistik.aktif ? Math.round((statistik.diDirektori / statistik.aktif) * 100) : 0;

  const kolom: Array<KolomKartu<BarisAnggota>> = [
    { kunci: "nomor", judul: kepala("nomor", "No. anggota"), lebar: "126px", mono: true, sel: (b) => b.nomorAnggota ?? "-" },
    {
      kunci: "anggota",
      judul: kepala("nama", "Anggota"),
      lebar: "minmax(0,1fr)",
      sel: (b) => (
        <NamaDua
          nama={
            <Link href={`/admin/anggota/${b.id}`} className="sentuh underline-offset-4 hover:text-crimson hover:underline">
              {b.nama}
            </Link>
          }
          bawah={b.email}
        />
      ),
    },
    { kunci: "institusi", judul: kepala("institusi", "Institusi"), lebar: "minmax(0,0.42fr)", sel: (b) => <span className="block truncate">{b.institusi}</span>, sembunyiMobile: true },
    { kunci: "berlaku", judul: kepala("berlaku", "Berlaku sampai"), lebar: "112px", sel: (b) => (b.berlakuSampai ? formatTanggalKalender(b.berlakuSampai, true) : "-") },
    { kunci: "status", judul: "Status", lebar: "136px", sel: (b) => (b.status ? <PilStatus status={STATUS_ANGGOTA_TAMPIL[b.status]} /> : null) },
  ];

  return (
    <>
      <Statistik
        className="mt-9"
        item={[
          { label: "Anggota aktif", nilai: statistik.aktif, keterangan: `dari ${statistik.terdaftar} terdaftar` },
          { label: "Segera berakhir", nilai: statistik.segeraBerakhir, keterangan: `dalam ${ambangHari} hari` },
          { label: "Kedaluwarsa", nilai: statistik.kedaluwarsa, keterangan: "belum memperpanjang" },
          { label: "Tampil di direktori", nilai: statistik.diDirektori, keterangan: `${persen}% dari anggota aktif` },
        ]}
      />
      <div className="mt-8">
        <KotakCari
          action="/admin/anggota"
          nilai={k.q}
          label="Cari anggota"
          placeholder="Cari nama, email, institusi, atau nomor anggota"
          tersembunyi={{ status: dasar.status, urut: dasar.urut, arah: dasar.arah }}
        />
      </div>
      <div className="mt-5">
        <FilterPil
          label="Saring status anggota"
          aktif={k.filter}
          pilihan={FILTER_ANGGOTA.map((f) => ({ nilai: f, label: LABEL_FILTER[f] }))}
          href={(f) => hrefDenganKueri("/admin/anggota", { ...dasar, status: f === "semua" ? undefined : f })}
        />
      </div>
      <p className="sr-only" aria-live="polite">
        {total} anggota ditemukan.
      </p>
      <div className="mt-6">
        <TabelKartu
          keterangan="Daftar anggota"
          kolom={kolom}
          baris={baris}
          kunciBaris={(b) => String(b.id)}
          aksen={(b) => AKSEN[b.status ?? "kedaluwarsa"]}
          kosong={k.q ? `Tidak ada anggota yang cocok dengan "${k.q}".` : "Belum ada anggota pada status ini."}
        />
      </div>
      <Pagination
        className="mt-8 justify-center"
        halaman={Math.min(halaman, totalHalaman)}
        totalHalaman={totalHalaman}
        dasar="/admin/anggota"
        kueri={dasar}
        gaya="bergaris"
      />
    </>
  );
}

/** Ekspor memakai filter, pencarian, dan urutan yang sedang tampil. */
async function TombolKepala({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const k = bacaKueriAnggota(await searchParams);
  const ekspor = hrefDenganKueri("/admin/anggota/ekspor", {
    q: k.q,
    status: k.filter === "semua" ? undefined : k.filter,
    urut: k.urutUrl,
    arah: k.urutUrl ? k.arah : undefined,
  });
  return (
    <div className="flex flex-wrap gap-3">
      <a href={ekspor} className={KELAS_TOMBOL_GARIS} download>
        Ekspor CSV
      </a>
      <Link href="/admin/anggota/baru" className={KELAS_TOMBOL_CRIMSON}>
        Tambah anggota manual
      </Link>
    </div>
  );
}

/** Daftar anggota (B5). */
export default function HalamanAnggota({ searchParams }: PageProps<"/admin/anggota">) {
  return (
    <Suspense fallback={<MemuatAdmin />}>
      <PanelAdmin
        aktif="anggota"
        isi={() => (
          <>
            <KepalaAdmin eyebrow="Anggota" judul="Daftar anggota" kanan={<TombolKepala searchParams={searchParams} />} />
            <Isi searchParams={searchParams} />
          </>
        )}
      />
    </Suspense>
  );
}

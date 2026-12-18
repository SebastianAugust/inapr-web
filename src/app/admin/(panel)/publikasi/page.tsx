import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FilterPil } from "@/components/admin";
import { Pemberitahuan } from "@/components/admin/detail";
import { TombolHapus } from "@/components/admin/formulir";
import { BarisKelola, KartuFormulir, TataLetakKelola } from "@/components/admin/konten";
import { KELAS_TOMBOL_CRIMSON } from "@/components/admin/kelas";
import { Pagination } from "@/components/ui/pagination";
import { getDb } from "@/db";
import { JENIS_PUBLIKASI } from "@/db/schema";
import { idDariParam, UKURAN_HALAMAN_ADMIN } from "@/lib/admin/aturan";
import { daftarPublikasiAdmin, publikasiUntukDiubah, type BarisPublikasiAdmin } from "@/lib/admin/data-konten";
import { adalahDoi, doiUntukFormulir, FILTER_PUBLIKASI, STATUS_TERBIT_TAMPIL, type FilterPublikasi } from "@/lib/admin/konten-aturan";
import { batasUnggahSaatIni } from "@/lib/admin/unggah-admin";
import { tanggalJakarta } from "@/lib/domain/tanggal";
import { LABEL_JENIS_PUBLIKASI } from "@/lib/publik/label";
import { hrefDenganKueri, nomorHalaman, pilihan, satu, type SearchParams } from "@/lib/publik/parameter";
import { urlMedia } from "@/lib/publik/tautan";
import { formatUkuran } from "@/lib/unggah";
import { KepalaAdmin, PanelAdmin } from "../panel";
import { hapusPublikasiAksi, simpanPublikasiAksi } from "./actions";
import { FormPublikasi, type NilaiPublikasi } from "./form-publikasi";
import { MemuatAdmin } from "@/components/admin/memuat";

export const metadata: Metadata = { title: "Publikasi", robots: { index: false, follow: false } };

const PESAN_HASIL: Record<string, string> = {
  disimpan: "Publikasi tersimpan sebagai draf.",
  terbit: "Publikasi tersimpan dan terbit.",
  dihapus: "Publikasi dihapus.",
};

const PILIHAN_JENIS = JENIS_PUBLIKASI.map((j) => ({ nilai: j, label: LABEL_JENIS_PUBLIKASI[j] }));

/** "Prosiding · 2026 · PDF 3,2 MB", "Jurnal · 2025 · DOI" (B8). */
function metaPublikasi(p: BarisPublikasiAdmin): string {
  const bagian: string[] = [LABEL_JENIS_PUBLIKASI[p.jenis], String(p.tahun)];
  if (p.ukuranPdf !== null) bagian.push(`PDF ${formatUkuran(p.ukuranPdf)}`);
  else if (adalahDoi(p.tautan)) bagian.push("DOI");
  return bagian.join(" · ");
}

async function Isi({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const filter: FilterPublikasi = pilihan(satu(sp, "jenis"), FILTER_PUBLIKASI) ?? "semua";
  const halaman = nomorHalaman(satu(sp, "halaman"));
  const ubahId = idDariParam(satu(sp, "ubah") ?? "");
  const hasil = satu(sp, "hasil");
  const [{ baris, total }, ubah, batasByte] = await Promise.all([
    daftarPublikasiAdmin({ filter, halaman, ukuran: UKURAN_HALAMAN_ADMIN }),
    ubahId ? publikasiUntukDiubah(ubahId) : null,
    batasUnggahSaatIni(getDb()),
  ]);
  const totalHalaman = Math.max(1, Math.ceil(total / UKURAN_HALAMAN_ADMIN));
  const kueriFilter = { jenis: filter === "semua" ? undefined : filter };
  const urlPdf = ubah?.berkasPath ? urlMedia(ubah.berkasPath) : null;

  const awal: NilaiPublikasi = ubah
    ? {
        jenis: ubah.jenis,
        judul: ubah.judul,
        penulis: ubah.penulis,
        tahun: String(ubah.tahun),
        doi: doiUntukFormulir(ubah.tautan),
        pdf: urlPdf ? { url: urlPdf, keterangan: ubah.ukuranPdf !== null ? formatUkuran(ubah.ukuranPdf) : "berkas tidak ditemukan" } : null,
      }
    : { jenis: filter === "semua" ? "prosiding" : filter, judul: "", penulis: "", tahun: tanggalJakarta(new Date()).slice(0, 4), doi: "", pdf: null };

  return (
    <>
      {hasil && PESAN_HASIL[hasil] && <Pemberitahuan nada="sukses">{PESAN_HASIL[hasil]}</Pemberitahuan>}
      {ubahId && !ubah && <Pemberitahuan nada="peringatan">Publikasi yang dipilih tidak ditemukan. Mungkin sudah dihapus.</Pemberitahuan>}
      <TataLetakKelola
        daftar={
          <>
            <FilterPil
              label="Saring publikasi"
              pilihan={FILTER_PUBLIKASI.map((f) => ({ nilai: f, label: f === "semua" ? "Semua" : LABEL_JENIS_PUBLIKASI[f] }))}
              aktif={filter}
              href={(f) => hrefDenganKueri("/admin/publikasi", { jenis: f === "semua" ? undefined : f })}
            />
            {baris.length === 0 ? (
              <p className="mt-5 rounded-[14px] bg-putih px-7 py-8 text-center text-teks-sekunder shadow-kartu">Belum ada publikasi di daftar ini.</p>
            ) : (
              <ul className="mt-5 flex flex-col gap-3" aria-label="Daftar publikasi">
                {baris.map((p) => (
                  <BarisKelola
                    key={p.id}
                    href={hrefDenganKueri("/admin/publikasi", { ...kueriFilter, halaman: halaman > 1 ? halaman : undefined, ubah: p.id })}
                    aktif={p.id === ubah?.id}
                    aksen={p.status === "terbit" ? "sukses" : "netral"}
                    judul={p.judul}
                    meta={metaPublikasi(p)}
                    status={STATUS_TERBIT_TAMPIL[p.status]}
                    label="Ubah publikasi"
                  />
                ))}
              </ul>
            )}
            <Pagination className="mt-8" halaman={halaman} totalHalaman={totalHalaman} dasar="/admin/publikasi" kueri={kueriFilter} gaya="bergaris" />
          </>
        }
        samping={
          <KartuFormulir id="judul-form-publikasi" eyebrow={ubah ? "Ubah publikasi" : "Tambah publikasi"} judul={ubah ? ubah.judul : "Publikasi baru"}>
            <FormPublikasi
              key={ubah?.id ?? "baru"}
              aksi={simpanPublikasiAksi}
              id={ubah?.id ?? null}
              filter={kueriFilter.jenis}
              awal={awal}
              jenis={PILIHAN_JENIS}
              batasByte={batasByte}
            />
            {ubah && (
              <TombolHapus aksi={hapusPublikasiAksi} id={ubah.id} label="Hapus publikasi" pertanyaan={`Hapus "${ubah.judul}"? Tindakan ini tidak bisa dibatalkan.`} />
            )}
          </KartuFormulir>
        }
      />
    </>
  );
}

/** Kelola publikasi (B8): daftar berfilter jenis di kiri, formulir tambah/ubah di kanan (`?ubah=id`). */
export default function HalamanPublikasi({ searchParams }: PageProps<"/admin/publikasi">) {
  return (
    <Suspense fallback={<MemuatAdmin />}>
      <PanelAdmin
        aktif="publikasi"
        isi={() => (
          <>
            <KepalaAdmin
              eyebrow="Publikasi"
              judul="Kelola publikasi"
              kanan={
                <Link href="/admin/publikasi" className={KELAS_TOMBOL_CRIMSON}>
                  Tambah publikasi
                </Link>
              }
            />
            <Isi searchParams={searchParams} />
          </>
        )}
      />
    </Suspense>
  );
}

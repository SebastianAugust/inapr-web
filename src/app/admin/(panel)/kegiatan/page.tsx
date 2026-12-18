import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { FilterPil } from "@/components/admin";
import { Pemberitahuan } from "@/components/admin/detail";
import { TombolHapus } from "@/components/admin/formulir";
import { BarisKelola, KartuFormulir, TataLetakKelola } from "@/components/admin/konten";
import { KELAS_TOMBOL_CRIMSON } from "@/components/admin/kelas";
import { Pagination } from "@/components/ui/pagination";
import { JENIS_KEGIATAN } from "@/db/schema";
import { idDariParam, UKURAN_HALAMAN_ADMIN } from "@/lib/admin/aturan";
import { daftarKegiatanAdmin, kegiatanUntukDiubah, type BarisKegiatanAdmin } from "@/lib/admin/data-konten";
import {
  bagianWib,
  FILTER_KEGIATAN,
  LABEL_FILTER_KEGIATAN,
  STATUS_KEGIATAN_TAMPIL,
  statusKegiatanAdmin,
  type FilterKegiatan,
  type StatusKegiatanAdmin,
} from "@/lib/admin/konten-aturan";
import { batasUnggahSaatIni } from "@/lib/admin/unggah-admin";
import { getDb } from "@/db";
import { bagianTanggal } from "@/lib/publik/format";
import { LABEL_JENIS_KEGIATAN } from "@/lib/publik/kegiatan";
import { hrefDenganKueri, nomorHalaman, pilihan, satu, type SearchParams } from "@/lib/publik/parameter";
import { urlMedia } from "@/lib/publik/tautan";
import { KepalaAdmin, PanelAdmin } from "../panel";
import { hapusKegiatanAksi, simpanKegiatanAksi } from "./actions";
import { FormKegiatan, type NilaiKegiatan } from "./form-kegiatan";
import { MemuatAdmin } from "@/components/admin/memuat";

export const metadata: Metadata = { title: "Kegiatan", robots: { index: false, follow: false } };

const AKSEN: Record<StatusKegiatanAdmin, "sukses" | "peringatan" | "netral"> = {
  dibuka: "sukses",
  penuh: "peringatan",
  ditutup: "peringatan",
  draf: "netral",
  selesai: "netral",
};

const PESAN_HASIL: Record<string, string> = {
  disimpan: "Kegiatan tersimpan sebagai draf.",
  terbit: "Kegiatan tersimpan dan terbit.",
  dihapus: "Kegiatan dihapus.",
};

const PILIHAN_JENIS = JENIS_KEGIATAN.map((j) => ({ nilai: j, label: LABEL_JENIS_KEGIATAN[j] }));

/** "Webinar · 14 Jan 2027 · 10.00" (jam tidak ditampilkan untuk kegiatan yang sudah selesai). */
function metaKegiatan(k: BarisKegiatanAdmin, status: StatusKegiatanAdmin): string {
  const b = bagianTanggal(k.mulai);
  const tgl = `${b.tgl} ${b.bulanPendek} ${b.tahun}`;
  return [LABEL_JENIS_KEGIATAN[k.jenis], tgl, status === "selesai" ? null : b.jam].filter(Boolean).join(" · ");
}

const KOSONG: NilaiKegiatan = {
  judul: "",
  jenis: "webinar",
  tanggal: "",
  jam: "",
  lokasiAtauTautan: "",
  kuota: "",
  deskripsi: "",
  tampilDiBeranda: false,
  sertifikatAktif: true,
  gambarUrl: null,
};

async function Isi({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const filter: FilterKegiatan = pilihan(satu(sp, "status"), FILTER_KEGIATAN) ?? "semua";
  const halaman = nomorHalaman(satu(sp, "halaman"));
  const ubahId = idDariParam(satu(sp, "ubah") ?? "");
  const hasil = satu(sp, "hasil");
  const sekarang = new Date();
  const [{ baris, total }, ubah, batasByte] = await Promise.all([
    daftarKegiatanAdmin({ filter, halaman, ukuran: UKURAN_HALAMAN_ADMIN, sekarang }),
    ubahId ? kegiatanUntukDiubah(ubahId) : null,
    batasUnggahSaatIni(getDb()),
  ]);
  const totalHalaman = Math.max(1, Math.ceil(total / UKURAN_HALAMAN_ADMIN));
  const kueriFilter = { status: filter === "semua" ? undefined : filter };

  const awal: NilaiKegiatan = ubah
    ? {
        judul: ubah.judul,
        jenis: ubah.jenis,
        ...bagianWib(ubah.mulai),
        lokasiAtauTautan: ubah.lokasiAtauTautan ?? "",
        kuota: ubah.kuota === null ? "" : String(ubah.kuota),
        deskripsi: ubah.deskripsi ?? "",
        tampilDiBeranda: ubah.tampilDiBeranda,
        sertifikatAktif: ubah.sertifikatAktif,
        gambarUrl: ubah.gambarPath ? urlMedia(ubah.gambarPath) : null,
      }
    : KOSONG;

  return (
    <>
      {hasil && PESAN_HASIL[hasil] && <Pemberitahuan nada="sukses">{PESAN_HASIL[hasil]}</Pemberitahuan>}
      {ubahId && !ubah && <Pemberitahuan nada="peringatan">Kegiatan yang dipilih tidak ditemukan. Mungkin sudah dihapus.</Pemberitahuan>}
      <TataLetakKelola
        daftar={
          <>
            <FilterPil
              label="Saring kegiatan"
              pilihan={FILTER_KEGIATAN.map((f) => ({ nilai: f, label: LABEL_FILTER_KEGIATAN[f] }))}
              aktif={filter}
              href={(f) => hrefDenganKueri("/admin/kegiatan", { status: f === "semua" ? undefined : f })}
            />
            {baris.length === 0 ? (
              <p className="mt-5 rounded-[14px] bg-putih px-7 py-8 text-center text-teks-sekunder shadow-kartu">Belum ada kegiatan di daftar ini.</p>
            ) : (
              <ul className="mt-5 flex flex-col gap-3" aria-label="Daftar kegiatan">
                {baris.map((k) => {
                  const st = statusKegiatanAdmin(k, k.pendaftar, sekarang);
                  return (
                    <BarisKelola
                      key={k.id}
                      href={hrefDenganKueri("/admin/kegiatan", { ...kueriFilter, halaman: halaman > 1 ? halaman : undefined, ubah: k.id })}
                      aktif={k.id === ubah?.id}
                      aksen={AKSEN[st]}
                      judul={k.judul}
                      meta={metaKegiatan(k, st)}
                      tengah={
                        <>
                          <span className="block font-mono text-[1rem] text-tinta">{k.pendaftar}</span>
                          <span className="block text-[0.875rem] text-teks-sekunder">pendaftar</span>
                        </>
                      }
                      status={STATUS_KEGIATAN_TAMPIL[st]}
                      label="Ubah kegiatan"
                    />
                  );
                })}
              </ul>
            )}
            <Pagination className="mt-8" halaman={halaman} totalHalaman={totalHalaman} dasar="/admin/kegiatan" kueri={kueriFilter} gaya="bergaris" />
          </>
        }
        samping={
          <KartuFormulir id="judul-form-kegiatan" eyebrow={ubah ? "Ubah kegiatan" : "Buat kegiatan"} judul={ubah ? ubah.judul : "Kegiatan baru"}>
            <FormKegiatan
              key={ubah?.id ?? "baru"}
              aksi={simpanKegiatanAksi}
              id={ubah?.id ?? null}
              filter={kueriFilter.status}
              awal={awal}
              jenis={PILIHAN_JENIS}
              batasByte={batasByte}
            />
            {ubah && (
              <>
                {ubah.pendaftar === 0 ? (
                  <TombolHapus aksi={hapusKegiatanAksi} id={ubah.id} label="Hapus kegiatan" pertanyaan={`Hapus "${ubah.judul}"? Tindakan ini tidak bisa dibatalkan.`} />
                ) : (
                  <p className="mt-5 border-t border-tinta/15 pt-4 text-[0.875rem] text-teks-sekunder">
                    Kegiatan dengan pendaftar tidak bisa dihapus. Simpan sebagai draf untuk menyembunyikannya.
                  </p>
                )}
              </>
            )}
          </KartuFormulir>
        }
      />
    </>
  );
}

/** Kelola kegiatan (B6): daftar berfilter di kiri, formulir buat/ubah di kanan (`?ubah=id`). */
export default function HalamanKegiatan({ searchParams }: PageProps<"/admin/kegiatan">) {
  return (
    <Suspense fallback={<MemuatAdmin />}>
      <PanelAdmin
        aktif="kegiatan"
        isi={() => (
          <>
            <KepalaAdmin
              eyebrow="Kegiatan"
              judul="Kelola kegiatan"
              kanan={
                <Link href="/admin/kegiatan" className={KELAS_TOMBOL_CRIMSON}>
                  Buat kegiatan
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

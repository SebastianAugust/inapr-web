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
import { KATEGORI_BERITA } from "@/db/schema";
import { idDariParam, UKURAN_HALAMAN_ADMIN } from "@/lib/admin/aturan";
import { beritaUntukDiubah, daftarBeritaAdmin, type BarisBeritaAdmin } from "@/lib/admin/data-konten";
import {
  bagianWib,
  FILTER_BERITA,
  LABEL_FILTER_BERITA,
  STATUS_BERITA_TAMPIL,
  statusBeritaAdmin,
  type FilterBerita,
  type StatusBeritaAdmin,
} from "@/lib/admin/konten-aturan";
import { batasUnggahSaatIni } from "@/lib/admin/unggah-admin";
import { bagianTanggal } from "@/lib/publik/format";
import { LABEL_KATEGORI_BERITA } from "@/lib/publik/label";
import { hrefDenganKueri, nomorHalaman, pilihan, satu, type SearchParams } from "@/lib/publik/parameter";
import { urlMedia } from "@/lib/publik/tautan";
import { KepalaAdmin, PanelAdmin } from "../panel";
import { hapusBeritaAksi, simpanBeritaAksi } from "./actions";
import { FormBerita, type NilaiBerita } from "./form-berita";
import { MemuatAdmin } from "@/components/admin/memuat";

export const metadata: Metadata = { title: "Berita", robots: { index: false, follow: false } };

const AKSEN: Record<StatusBeritaAdmin, "sukses" | "peringatan" | "netral"> = { terbit: "sukses", terjadwal: "peringatan", draf: "netral" };

const PESAN_HASIL: Record<string, string> = {
  disimpan: "Berita tersimpan sebagai draf.",
  terbit: "Berita terbit.",
  dijadwalkan: "Berita dijadwalkan terbit.",
  dihapus: "Berita dihapus.",
};

const PILIHAN_KATEGORI = KATEGORI_BERITA.map((k) => ({ nilai: k, label: LABEL_KATEGORI_BERITA[k] }));

function tgl(w: Date, jam = false): string {
  const b = bagianTanggal(w);
  return `${b.tgl} ${b.bulanPendek} ${b.tahun}${jam ? ` ${b.jam}` : ""}`;
}

/** "Berita · 13 Des 2026", "Pengumuman · dijadwalkan 20 Des 2026 08.00", "Berita · terakhir diubah 12 Des 2026" (B7). */
function metaBerita(b: BarisBeritaAdmin, st: StatusBeritaAdmin): string {
  const kat = LABEL_KATEGORI_BERITA[b.kategori];
  if (st === "draf") return `${kat} · terakhir diubah ${tgl(b.diperbaruiPada)}`;
  if (st === "terjadwal" && b.terbitPada) return `${kat} · dijadwalkan ${tgl(b.terbitPada, true)}`;
  return `${kat} · ${tgl(b.terbitPada ?? b.diperbaruiPada)}`;
}

const KOSONG: NilaiBerita = { judul: "", kategori: "berita", isi: "", waktuTerbit: "sekarang", tanggalTerbit: "", jamTerbit: "", sampulUrl: null };

async function Isi({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const filter: FilterBerita = pilihan(satu(sp, "status"), FILTER_BERITA) ?? "semua";
  const halaman = nomorHalaman(satu(sp, "halaman"));
  const ubahId = idDariParam(satu(sp, "ubah") ?? "");
  const hasil = satu(sp, "hasil");
  const sekarang = new Date();
  const [{ baris, total }, ubah, batasByte] = await Promise.all([
    daftarBeritaAdmin({ filter, halaman, ukuran: UKURAN_HALAMAN_ADMIN, sekarang }),
    ubahId ? beritaUntukDiubah(ubahId) : null,
    batasUnggahSaatIni(getDb()),
  ]);
  const totalHalaman = Math.max(1, Math.ceil(total / UKURAN_HALAMAN_ADMIN));
  const kueriFilter = { status: filter === "semua" ? undefined : filter };

  // Jadwal ditampilkan bila waktu terbit masih di masa depan (terjadwal) atau draf yang menyimpan jadwal.
  const pakaiJadwal = Boolean(ubah?.terbitPada && (ubah.status === "draf" || ubah.terbitPada.getTime() > sekarang.getTime()));
  const jadwal = pakaiJadwal && ubah?.terbitPada ? bagianWib(ubah.terbitPada) : null;
  const awal: NilaiBerita = ubah
    ? {
        judul: ubah.judul,
        kategori: ubah.kategori,
        isi: ubah.isi,
        waktuTerbit: jadwal ? "jadwal" : "sekarang",
        tanggalTerbit: jadwal?.tanggal ?? "",
        jamTerbit: jadwal?.jam ?? "",
        sampulUrl: ubah.gambarPath ? urlMedia(ubah.gambarPath) : null,
      }
    : KOSONG;

  return (
    <>
      {hasil && PESAN_HASIL[hasil] && <Pemberitahuan nada="sukses">{PESAN_HASIL[hasil]}</Pemberitahuan>}
      {ubahId && !ubah && <Pemberitahuan nada="peringatan">Berita yang dipilih tidak ditemukan. Mungkin sudah dihapus.</Pemberitahuan>}
      <TataLetakKelola
        daftar={
          <>
            <FilterPil
              label="Saring berita"
              pilihan={FILTER_BERITA.map((f) => ({ nilai: f, label: LABEL_FILTER_BERITA[f] }))}
              aktif={filter}
              href={(f) => hrefDenganKueri("/admin/berita", { status: f === "semua" ? undefined : f })}
            />
            {baris.length === 0 ? (
              <p className="mt-5 rounded-[14px] bg-putih px-7 py-8 text-center text-teks-sekunder shadow-kartu">Belum ada berita di daftar ini.</p>
            ) : (
              <ul className="mt-5 flex flex-col gap-3" aria-label="Daftar berita">
                {baris.map((b) => {
                  const st = statusBeritaAdmin(b, sekarang);
                  return (
                    <BarisKelola
                      key={b.id}
                      href={hrefDenganKueri("/admin/berita", { ...kueriFilter, halaman: halaman > 1 ? halaman : undefined, ubah: b.id })}
                      aktif={b.id === ubah?.id}
                      aksen={AKSEN[st]}
                      judul={b.judul}
                      meta={metaBerita(b, st)}
                      status={STATUS_BERITA_TAMPIL[st]}
                      label="Ubah berita"
                    />
                  );
                })}
              </ul>
            )}
            <Pagination className="mt-8" halaman={halaman} totalHalaman={totalHalaman} dasar="/admin/berita" kueri={kueriFilter} gaya="bergaris" />
          </>
        }
        samping={
          <KartuFormulir id="judul-form-berita" eyebrow={ubah ? "Ubah berita" : "Tulis berita"} judul={ubah ? ubah.judul : "Berita baru"}>
            <FormBerita
              key={ubah?.id ?? "baru"}
              aksi={simpanBeritaAksi}
              id={ubah?.id ?? null}
              filter={kueriFilter.status}
              awal={awal}
              kategori={PILIHAN_KATEGORI}
              batasByte={batasByte}
            />
            {ubah && <TombolHapus aksi={hapusBeritaAksi} id={ubah.id} label="Hapus berita" pertanyaan={`Hapus "${ubah.judul}"? Tindakan ini tidak bisa dibatalkan.`} />}
          </KartuFormulir>
        }
      />
    </>
  );
}

/** Kelola berita (B7): daftar berfilter di kiri, formulir tulis/ubah di kanan (`?ubah=id`). */
export default function HalamanBerita({ searchParams }: PageProps<"/admin/berita">) {
  return (
    <Suspense fallback={<MemuatAdmin />}>
      <PanelAdmin
        aktif="berita"
        isi={() => (
          <>
            <KepalaAdmin
              eyebrow="Berita"
              judul="Kelola berita"
              kanan={
                <Link href="/admin/berita" className={KELAS_TOMBOL_CRIMSON}>
                  Tulis berita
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

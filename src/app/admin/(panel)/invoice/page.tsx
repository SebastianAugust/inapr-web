import type { Metadata } from "next";
import { Suspense } from "react";
import { FilterPil, NamaDua, PilStatus, Statistik, TabelKartu, TautanAksi, type KolomKartu } from "@/components/admin";
import { KELAS_TOMBOL_GARIS } from "@/components/admin/kelas";
import { Pagination } from "@/components/ui/pagination";
import {
  FILTER_INVOICE,
  JENIS_PEMBAYARAN_TAMPIL,
  nomorInvoice,
  STATUS_PEMBAYARAN_TAMPIL,
  UKURAN_HALAMAN_ADMIN,
  type FilterInvoice,
} from "@/lib/admin/aturan";
import { daftarPembayaran, type BarisPembayaran } from "@/lib/admin/data";
import { formatRupiah, formatTglBulan } from "@/lib/publik/format";
import { hrefDenganKueri, nomorHalaman, pilihan, satu, type SearchParams } from "@/lib/publik/parameter";
import { KepalaAdmin, PanelAdmin } from "../panel";
import { MemuatAdmin } from "@/components/admin/memuat";

export const metadata: Metadata = { title: "Invoice", robots: { index: false, follow: false } };

const LABEL_FILTER: Record<FilterInvoice, string> = {
  semua: "Semua",
  daftar: "Pendaftaran baru",
  perpanjang: "Perpanjangan",
  menunggu: "Menunggu",
  ditolak: "Ditolak",
};

const AKSEN = { menunggu: "peringatan", diterima: "sukses", ditolak: "bahaya" } as const;

const kolom: Array<KolomKartu<BarisPembayaran>> = [
  { kunci: "nomor", judul: "No. invoice", lebar: "126px", mono: true, sel: (b) => nomorInvoice(b.id) },
  { kunci: "pembayar", judul: "Pembayar", lebar: "minmax(0,1fr)", sel: (b) => <NamaDua nama={b.nama} bawah={JENIS_PEMBAYARAN_TAMPIL[b.jenis]} /> },
  { kunci: "jumlah", judul: "Jumlah", lebar: "104px", sel: (b) => <span className="text-[1.0625rem] font-semibold">{formatRupiah(b.jumlah)}</span> },
  { kunci: "tanggal", judul: "Tanggal", lebar: "84px", sel: (b) => <span className="text-teks-sekunder">{formatTglBulan(b.dibuatPada)}</span> },
  { kunci: "status", judul: "Status", lebar: "120px", sel: (b) => <PilStatus status={STATUS_PEMBAYARAN_TAMPIL[b.status]} /> },
  {
    kunci: "aksi",
    judul: <span className="sr-only">Aksi</span>,
    lebar: "104px",
    rata: "kanan",
    sel: (b) => (
      <TautanAksi href={`/admin/invoice/${b.id}`} label={`Lihat bukti ${nomorInvoice(b.id)} ${b.nama}`}>
        Lihat bukti
      </TautanAksi>
    ),
  },
];

function filterDari(sp: SearchParams): FilterInvoice {
  return pilihan(satu(sp, "filter"), FILTER_INVOICE) ?? "semua";
}

async function Isi({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const filter = filterDari(sp);
  const halaman = nomorHalaman(satu(sp, "halaman"));
  const { baris, total, statistik } = await daftarPembayaran({ filter, halaman, ukuran: UKURAN_HALAMAN_ADMIN });
  const totalHalaman = Math.max(1, Math.ceil(total / UKURAN_HALAMAN_ADMIN));
  const kueri = { filter: filter === "semua" ? undefined : filter };

  return (
    <>
      <Statistik
        className="mt-9"
        item={[
          { label: "Terkumpul bulan ini", nilai: formatRupiah(statistik.terkumpulBulanIni), keterangan: `${statistik.lunasBulanIni} pembayaran lunas` },
          {
            label: "Menunggu diperiksa",
            nilai: statistik.menunggu,
            keterangan: statistik.terlamaHari === null ? "tidak ada antrean" : `terlama ${statistik.terlamaHari} hari`,
          },
          { label: "Perpanjangan", nilai: statistik.perpanjanganBulanIni, keterangan: "bulan ini" },
          { label: "Ditolak", nilai: statistik.ditolakBulanIni, keterangan: "bulan ini" },
        ]}
      />
      <div className="mt-8">
        <FilterPil
          label="Saring pembayaran"
          aktif={filter}
          pilihan={FILTER_INVOICE.map((f) => ({ nilai: f, label: LABEL_FILTER[f] }))}
          href={(f) => hrefDenganKueri("/admin/invoice", { filter: f === "semua" ? undefined : f })}
        />
      </div>
      <div className="mt-6">
        <TabelKartu
          keterangan="Daftar pembayaran"
          kolom={kolom}
          baris={baris}
          kunciBaris={(b) => String(b.id)}
          aksen={(b) => AKSEN[b.status]}
          kosong="Belum ada pembayaran pada saringan ini."
        />
      </div>
      <Pagination className="mt-8 justify-center" halaman={Math.min(halaman, totalHalaman)} totalHalaman={totalHalaman} dasar="/admin/invoice" kueri={kueri} gaya="bergaris" />
    </>
  );
}

async function TombolEkspor({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const filter = filterDari(await searchParams);
  return (
    <a href={hrefDenganKueri("/admin/invoice/ekspor", { filter: filter === "semua" ? undefined : filter })} className={KELAS_TOMBOL_GARIS} download>
      Ekspor CSV
    </a>
  );
}

/** Pembayaran pendaftaran dan perpanjangan (B9). Menunggu tampil paling atas. */
export default function HalamanInvoice({ searchParams }: PageProps<"/admin/invoice">) {
  return (
    <Suspense fallback={<MemuatAdmin />}>
      <PanelAdmin
        aktif="invoice"
        isi={() => (
          <>
            <KepalaAdmin eyebrow="Invoice" judul="Pembayaran" kanan={<TombolEkspor searchParams={searchParams} />} />
            <Isi searchParams={searchParams} />
          </>
        )}
      />
    </Suspense>
  );
}

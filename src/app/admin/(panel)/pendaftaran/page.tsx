import type { Metadata } from "next";
import { Suspense } from "react";
import { FilterPil } from "@/components/admin";
import { Pagination } from "@/components/ui/pagination";
import { FILTER_PENDAFTARAN, UKURAN_HALAMAN_ADMIN, type FilterPendaftaran } from "@/lib/admin/aturan";
import { daftarPendaftaran } from "@/lib/admin/data";
import { hrefDenganKueri, nomorHalaman, pilihan, satu, type SearchParams } from "@/lib/publik/parameter";
import { KepalaAdmin, PanelAdmin } from "../panel";
import { BarisPendaftaranKartu } from "./baris";
import { MemuatAdmin } from "@/components/admin/memuat";

export const metadata: Metadata = { title: "Pendaftaran", robots: { index: false, follow: false } };

const LABEL: Record<FilterPendaftaran, string> = { menunggu: "Menunggu", disetujui: "Disetujui", ditolak: "Ditolak", semua: "Semua" };
const KOSONG: Record<FilterPendaftaran, string> = {
  menunggu: "Tidak ada pendaftaran yang menunggu diperiksa.",
  disetujui: "Belum ada pendaftaran yang disetujui.",
  ditolak: "Belum ada pendaftaran yang ditolak.",
  semua: "Belum ada pendaftaran.",
};

async function Isi({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const filter = pilihan(satu(sp, "status"), FILTER_PENDAFTARAN) ?? "menunggu";
  const halaman = nomorHalaman(satu(sp, "halaman"));
  const { baris, total, hitung } = await daftarPendaftaran({ filter, halaman, ukuran: UKURAN_HALAMAN_ADMIN });
  const totalHalaman = Math.max(1, Math.ceil(total / UKURAN_HALAMAN_ADMIN));
  const jumlah: Record<FilterPendaftaran, number> = { ...hitung, semua: hitung.menunggu + hitung.disetujui + hitung.ditolak };

  return (
    <>
      <div className="mt-8">
        <FilterPil
          label="Saring status pendaftaran"
          aktif={filter}
          pilihan={FILTER_PENDAFTARAN.map((f) => ({ nilai: f, label: LABEL[f], jumlah: jumlah[f] }))}
          href={(f) => hrefDenganKueri("/admin/pendaftaran", { status: f === "menunggu" ? undefined : f })}
        />
      </div>
      {baris.length === 0 ? (
        <p className="mt-8 rounded-[14px] bg-putih px-7 py-8 text-center text-teks-sekunder shadow-kartu">{KOSONG[filter]}</p>
      ) : (
        <ul className="mt-6 flex max-w-[970px] flex-col gap-3" aria-label={`Pendaftaran ${LABEL[filter].toLowerCase()}`}>
          {baris.map((b) => (
            <BarisPendaftaranKartu key={b.id} b={b} />
          ))}
        </ul>
      )}
      <Pagination
        className="mt-8 justify-center"
        halaman={Math.min(halaman, totalHalaman)}
        totalHalaman={totalHalaman}
        dasar="/admin/pendaftaran"
        kueri={{ status: filter === "menunggu" ? undefined : filter }}
        gaya="bergaris"
      />
    </>
  );
}

/** Daftar pendaftaran (B2, bagian daftar). Antrean menunggu tampil paling lama di atas. */
export default function HalamanPendaftaran({ searchParams }: PageProps<"/admin/pendaftaran">) {
  return (
    <Suspense fallback={<MemuatAdmin />}>
      <PanelAdmin
        aktif="pendaftaran"
        isi={() => (
          <>
            <KepalaAdmin eyebrow="Pendaftaran" judul="Periksa pendaftaran" />
            <Isi searchParams={searchParams} />
          </>
        )}
      />
    </Suspense>
  );
}

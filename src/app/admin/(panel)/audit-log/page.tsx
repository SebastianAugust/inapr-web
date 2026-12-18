import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import {
  FilterPil,
  KotakCari,
  TabelKartu,
  type KolomKartu,
} from "@/components/admin";
import { Pagination } from "@/components/ui/pagination";
import {
  aksenAudit,
  bacaKueriAudit,
  KELOMPOK_AUDIT,
  kalimatAudit,
  LABEL_KELOMPOK_AUDIT,
  type KueriAudit,
} from "@/lib/admin/audit-tampil";
import {
  daftarAudit,
  daftarPelakuAudit,
  type BarisAudit,
} from "@/lib/admin/data-audit";
import { bagianTanggal } from "@/lib/publik/format";
import {
  hrefDenganKueri,
  nomorHalaman,
  satu,
  type SearchParams,
} from "@/lib/publik/parameter";
import { KepalaAdmin, PanelAdmin } from "../panel";
import { MemuatAdmin } from "@/components/admin/memuat";

export const metadata: Metadata = {
  title: "Audit log",
  robots: { index: false, follow: false },
};

const UKURAN = 20;

/** "13 Des 10.52" (B10). */
function waktuPendek(w: Date): string {
  const b = bagianTanggal(w);
  return `${b.tgl} ${b.bulanPendek} ${b.jam}`;
}

function kueriUrl(k: KueriAudit): Record<string, string | undefined> {
  return {
    q: k.q,
    kelompok: k.kelompok === "semua" ? undefined : k.kelompok,
    pelaku: k.pelaku === undefined ? undefined : String(k.pelaku),
    dari: k.dari,
    sampai: k.sampai,
  };
}

const KELAS_KONTROL =
  "block h-[46px] w-full rounded-full border-2 border-rose-pucat bg-putih px-4 text-[0.9375rem] text-tinta focus:border-crimson";

const KOLOM: Array<KolomKartu<BarisAudit>> = [
  {
    kunci: "waktu",
    judul: "Waktu",
    lebar: "112px",
    mono: true,
    sel: (b) => (
      <time dateTime={b.waktu.toISOString()} className="text-teks-sekunder">
        {waktuPendek(b.waktu)}
      </time>
    ),
  },
  {
    kunci: "pelaku",
    judul: "Pengurus",
    lebar: "minmax(0,170px)",
    sel: (b) => (
      <span className="block truncate font-semibold">
        {b.pelaku ?? "Sistem"}
      </span>
    ),
  },
  {
    kunci: "tindakan",
    judul: "Tindakan",
    lebar: "minmax(0,1fr)",
    sel: (b) => (
      <span className="block break-words">
        {kalimatAudit(b.aksi, b.detail)}
      </span>
    ),
  },
  {
    kunci: "objek",
    judul: "Objek",
    lebar: "minmax(0,190px)",
    sel: (b) => (
      <span className="block truncate text-[0.875rem] text-teks-sekunder">
        {b.objek}
      </span>
    ),
  },
];

async function Isi({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const k = bacaKueriAudit(sp);
  const halaman = nomorHalaman(satu(sp, "halaman"));
  const [{ baris, total }, pelaku] = await Promise.all([
    daftarAudit({ ...k, halaman, ukuran: UKURAN }),
    daftarPelakuAudit(),
  ]);
  const totalHalaman = Math.max(1, Math.ceil(total / UKURAN));
  const url = kueriUrl(k);
  const adaFilterLanjut = k.pelaku !== undefined || k.dari || k.sampai;

  return (
    <div className="mt-7 flex flex-col gap-5">
      <KotakCari
        action="/admin/audit-log"
        nilai={k.q}
        placeholder="Cari tindakan atau nama"
        label="Cari tindakan atau nama pengurus"
        tersembunyi={{
          kelompok: url.kelompok,
          pelaku: url.pelaku,
          dari: url.dari,
          sampai: url.sampai,
        }}
      />
      <FilterPil
        label="Saring kelompok tindakan"
        pilihan={KELOMPOK_AUDIT.map((x) => ({
          nilai: x,
          label: LABEL_KELOMPOK_AUDIT[x],
        }))}
        aktif={k.kelompok}
        href={(x) =>
          hrefDenganKueri("/admin/audit-log", {
            ...url,
            kelompok: x === "semua" ? undefined : x,
          })
        }
      />
      <form
        action="/admin/audit-log"
        method="get"
        className="flex flex-wrap items-end gap-3"
        aria-label="Saring pengurus dan tanggal"
      >
        {url.q && <input type="hidden" name="q" value={url.q} />}
        {url.kelompok && (
          <input type="hidden" name="kelompok" value={url.kelompok} />
        )}
        <label className="min-w-[200px] flex-1 sm:max-w-[260px]">
          <span className="mb-1 block text-[0.8125rem] font-semibold text-crimson">
            Pengurus
          </span>
          <select
            name="pelaku"
            defaultValue={url.pelaku ?? ""}
            className={KELAS_KONTROL}
          >
            <option value="">Semua pengurus</option>
            <option value="sistem">Sistem</option>
            {pelaku.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nama}
              </option>
            ))}
          </select>
        </label>
        <label className="w-[170px]">
          <span className="mb-1 block text-[0.8125rem] font-semibold text-crimson">
            Dari tanggal
          </span>
          <input
            type="date"
            name="dari"
            defaultValue={k.dari}
            className={KELAS_KONTROL}
          />
        </label>
        <label className="w-[170px]">
          <span className="mb-1 block text-[0.8125rem] font-semibold text-crimson">
            Sampai tanggal
          </span>
          <input
            type="date"
            name="sampai"
            defaultValue={k.sampai}
            className={KELAS_KONTROL}
          />
        </label>
        <button
          type="submit"
          className="inline-flex h-[46px] items-center rounded-full bg-crimson px-5 text-[0.9375rem] font-semibold text-putih hover:bg-crimson-tua"
        >
          Terapkan
        </button>
        {adaFilterLanjut && (
          <Link
            href={hrefDenganKueri("/admin/audit-log", {
              q: url.q,
              kelompok: url.kelompok,
            })}
            className="inline-flex h-[46px] items-center px-2 text-[0.9375rem] font-semibold text-crimson underline underline-offset-4"
          >
            Hapus saringan
          </Link>
        )}
      </form>
      <TabelKartu
        kolom={KOLOM}
        baris={baris}
        kunciBaris={(b) => String(b.id)}
        aksen={(b) => aksenAudit(b.aksi)}
        keterangan="Riwayat tindakan pengurus"
        kosong="Belum ada tindakan yang cocok dengan saringan ini."
        rapat
      />
      <Pagination
        className="mt-3"
        halaman={halaman}
        totalHalaman={totalHalaman}
        dasar="/admin/audit-log"
        kueri={url}
        gaya="bergaris"
      />
    </div>
  );
}

/** Audit log (B10): riwayat tindakan pengurus, hanya baca. Semua admin boleh membuka (prompt tugas, menu sidebar). */
export default function HalamanAuditLog({
  searchParams,
}: PageProps<"/admin/audit-log">) {
  return (
    <Suspense fallback={<MemuatAdmin />}>
      <PanelAdmin
        aktif="audit-log"
        isi={() => (
          <>
            <KepalaAdmin
              eyebrow="Audit log"
              judul="Riwayat tindakan pengurus"
            />
            <Isi searchParams={searchParams} />
          </>
        )}
      />
    </Suspense>
  );
}

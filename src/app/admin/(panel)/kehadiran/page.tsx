import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { FilterPil, NamaDua, PanahKanan, RemahRoti, Statistik, TabelKartu, TautanAksi } from "@/components/admin";
import { KELAS_TOMBOL_GARIS } from "@/components/admin/kelas";
import { getDb } from "@/db";
import { idDariParam } from "@/lib/admin/aturan";
import { formatTanggal } from "@/lib/publik/format";
import { LABEL_JENIS_KEGIATAN } from "@/lib/publik/kegiatan";
import { satu, type SearchParams } from "@/lib/publik/parameter";
import { daftarKegiatanKehadiran, dataKehadiran } from "@/lib/sertifikat/layanan";
import { KepalaAdmin, PanelAdmin } from "../panel";
import { TabelKehadiran, TombolTerbitkan, type BarisKehadiran } from "./tabel-kehadiran";
import { MemuatAdmin } from "@/components/admin/memuat";

/**
 * Server action di halaman ini membuat PDF (kartu, surat sambutan, atau sertifikat) dan mengirim email berlampiran;
 * di hosting serverless batas waktu action mengikuti halaman.
 */
export const maxDuration = 30;

export const metadata: Metadata = { title: "Kehadiran dan sertifikat", robots: { index: false, follow: false } };

const FILTER = ["semua", "anggota", "umum", "hadir"] as const;
type Filter = (typeof FILTER)[number];
const LABEL_FILTER: Record<Filter, string> = { semua: "Semua", anggota: "Anggota", umum: "Umum", hadir: "Hadir" };

/** Tanpa ?kegiatan: pilih kegiatan (webinar atau kegiatan yang punya pendaftar). */
async function PilihKegiatan() {
  await connection();
  const daftar = await daftarKegiatanKehadiran(getDb());
  return (
    <>
      <KepalaAdmin eyebrow="Kehadiran dan sertifikat" judul="Pilih kegiatan" />
      <p className="mt-2 text-[1rem] text-teks-sekunder">Pilih webinar untuk menandai kehadiran peserta dan menerbitkan sertifikat.</p>
      <div className="mt-8">
        <TabelKartu
          kolom={[
            {
              kunci: "kegiatan",
              judul: "Kegiatan",
              lebar: "minmax(0,1fr)",
              sel: (k) => <NamaDua nama={k.judul} bawah={`${LABEL_JENIS_KEGIATAN[k.jenis]} · ${formatTanggal(k.mulai)}`} />,
            },
            { kunci: "terdaftar", judul: "Terdaftar", lebar: "100px", mono: true, sel: (k) => <><span className="lg:sr-only">Terdaftar: </span>{k.pendaftar}</> },
            { kunci: "hadir", judul: "Hadir", lebar: "80px", mono: true, sel: (k) => <><span className="lg:sr-only">Hadir: </span>{k.hadir}</> },
            { kunci: "terbit", judul: "Sertifikat", lebar: "100px", mono: true, sel: (k) => <><span className="lg:sr-only">Sertifikat terbit: </span>{k.terbit}</> },
            {
              kunci: "buka",
              judul: <span className="sr-only">Aksi</span>,
              lebar: "90px",
              rata: "kanan",
              sel: (k) => (
                <TautanAksi href={`/admin/kehadiran?kegiatan=${k.id}`} label={`Buka kehadiran ${k.judul}`}>
                  Buka <PanahKanan />
                </TautanAksi>
              ),
            },
          ]}
          baris={daftar}
          kunciBaris={(k) => String(k.id)}
          aksen={(k) => (k.terbit > 0 ? "sukses" : k.hadir > 0 ? "peringatan" : "netral")}
          keterangan="Kegiatan dengan peserta"
          kosong="Belum ada webinar."
        />
      </div>
    </>
  );
}

async function Kehadiran({ kegiatanId, filter }: { kegiatanId: number; filter: Filter }) {
  await connection();
  const data = await dataKehadiran(getDb(), kegiatanId);
  if (!data) {
    return (
      <>
        <RemahRoti item={[{ label: "Kegiatan", href: "/admin/kehadiran" }, { label: "Tidak ditemukan" }]} />
        <KepalaAdmin eyebrow="Kehadiran dan sertifikat" judul="Kegiatan tidak ditemukan" />
      </>
    );
  }
  const { kegiatan: k, peserta } = data;
  const hadir = peserta.filter((p) => p.hadir);
  const anggotaHadir = hadir.filter((p) => p.anggotaAktif);
  const terbit = peserta.filter((p) => p.statusSertifikat === "terbit").length;
  const menunggu = peserta.filter((p) => p.statusSertifikat === "menunggu").length;
  const persen = peserta.length ? Math.round((hadir.length / peserta.length) * 100) : 0;

  const tampil = peserta.filter((p) =>
    filter === "anggota" ? p.anggotaAktif : filter === "umum" ? !p.anggotaAktif : filter === "hadir" ? p.hadir : true,
  );
  const baris: BarisKehadiran[] = tampil.map((p) => ({
    id: p.id,
    nama: p.nama,
    email: p.email,
    anggota: p.anggotaAktif,
    telegram: p.sudahTelegram,
    hadir: p.hadir,
    sertifikat: p.statusSertifikat,
  }));
  const href = (f: Filter) => `/admin/kehadiran?kegiatan=${k.id}${f === "semua" ? "" : `&filter=${f}`}`;

  return (
    <>
      <RemahRoti item={[{ label: "Kegiatan", href: "/admin/kehadiran" }, { label: k.judul }]} />
      <KepalaAdmin
        eyebrow="Kehadiran dan sertifikat"
        judul={k.judul}
        kanan={
          <div className="flex flex-wrap items-start gap-3">
            <a href={`/admin/kehadiran/ekspor?kegiatan=${k.id}`} className={KELAS_TOMBOL_GARIS} download>
              Ekspor CSV
            </a>
            {k.sertifikatAktif && <TombolTerbitkan kegiatanId={k.id} menunggu={menunggu} />}
          </div>
        }
      />
      <Statistik
        className="mt-8"
        item={[
          { label: "Terdaftar", nilai: String(peserta.length), keterangan: formatTanggal(k.mulai) },
          { label: "Hadir", nilai: String(hadir.length), keterangan: `${persen}% dari terdaftar` },
          { label: "Anggota yang hadir", nilai: String(anggotaHadir.length), keterangan: k.sertifikatAktif ? "berhak sertifikat" : "sertifikat tidak diaktifkan" },
          { label: "Sertifikat terbit", nilai: String(terbit), keterangan: `${menunggu} menunggu` },
        ]}
      />
      <div className="mt-8">
        <FilterPil label="Saring peserta" pilihan={FILTER.map((f) => ({ nilai: f, label: LABEL_FILTER[f] }))} aktif={filter} href={href} />
      </div>
      <TabelKehadiran kegiatanId={k.id} baris={baris} />
      <p className="mt-5 text-[0.9375rem] text-teks-sekunder">
        Sertifikat hanya terbit untuk peserta yang berstatus anggota aktif dan ditandai hadir. Peserta umum tetap tercatat, tanpa sertifikat.
      </p>
    </>
  );
}

async function Isi({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const sp = await searchParams;
  const id = idDariParam(satu(sp, "kegiatan") ?? "");
  const f = satu(sp, "filter");
  const filter: Filter = FILTER.includes(f as Filter) ? (f as Filter) : "semua";
  return id ? <Kehadiran kegiatanId={id} filter={filter} /> : <PilihKegiatan />;
}

/** Kehadiran dan sertifikat (B3). */
export default function HalamanKehadiran({ searchParams }: PageProps<"/admin/kehadiran">) {
  return (
    <Suspense fallback={<MemuatAdmin />}>
      <PanelAdmin aktif="sertifikat" isi={() => <Isi searchParams={searchParams} />} />
    </Suspense>
  );
}

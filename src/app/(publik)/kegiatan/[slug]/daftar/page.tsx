import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { JudulKeping, KELAS_HALAMAN, KepalaHalaman, Memuat } from "@/components/publik";
import { kegiatanDenganSlug } from "@/lib/publik/data";
import { formatJam, formatTglBulan } from "@/lib/publik/format";
import { statusPendaftaranKegiatan } from "@/lib/publik/kegiatan";
import { platformPublik } from "@/lib/publik/tautan";
import { FormDaftarWebinar } from "./form-webinar";

export const metadata: Metadata = { title: "Daftar webinar", robots: { index: false } };

const PESAN_TUTUP = {
  penuh: "Kuota peserta webinar ini sudah terisi.",
  ditutup: "Pendaftaran webinar ini sudah ditutup.",
  selesai: "Webinar ini sudah selesai.",
} as const;

async function Isi({ params }: { params: PageProps<"/kegiatan/[slug]/daftar">["params"] }) {
  const { slug } = await params;
  const k = await kegiatanDenganSlug(slug);
  // Pendaftaran peserta (N4) hanya untuk webinar; jenis lain tidak membuka formulir.
  if (!k || k.jenis !== "webinar") notFound();

  const status = statusPendaftaranKegiatan(k, k.jumlahPendaftar, new Date());
  const pembicara = k.pembicara?.map((p) => p.nama).filter(Boolean).join(", ");
  const keterangan = [pembicara, platformPublik(k.lokasiAtauTautan), "terbuka untuk umum."].filter(Boolean).join(" · ");

  const kepala = (
    <>
      <JudulKeping eyebrow="Webinar" judul={k.judul} besar />
      <p className="mt-2 text-[1.0625rem] text-tinta-lembut">{keterangan}</p>
      {k.sertifikatAktif && (
        <p className="mt-4 inline-flex min-h-12 items-center rounded-full border-2 border-crimson px-5 text-[1rem] font-semibold text-tinta">
          Sertifikat khusus anggota yang hadir
        </p>
      )}
    </>
  );

  return (
    <FormDaftarWebinar
      slug={k.slug}
      kepala={kepala}
      jadwal={`${formatTglBulan(k.mulai)} · ${formatJam(k.mulai, k.selesai)}`}
      terbuka={status === "dibuka"}
      pesanTutup={status === "dibuka" ? undefined : PESAN_TUTUP[status]}
    />
  );
}

/** Daftar webinar (N4). */
export default function HalamanDaftarWebinar({ params }: PageProps<"/kegiatan/[slug]/daftar">) {
  return (
    <div className={KELAS_HALAMAN}>
      <KepalaHalaman eyebrow="Webinar" judul="Daftar webinar" deskripsi="Terbuka untuk umum. Anggota yang hadir bisa mengklaim sertifikat." />
      <Suspense fallback={<Memuat tinggi="h-[900px]" className="mt-8" />}>
        <Isi params={params} />
      </Suspense>
    </div>
  );
}

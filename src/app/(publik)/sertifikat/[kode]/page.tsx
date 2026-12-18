import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { KELAS_HALAMAN, KepalaHalaman, Memuat } from "@/components/publik";
import { BarisData, KartuHasil } from "@/components/sertifikat";
import { TombolTautan } from "@/components/ui/tombol";
import { getDb } from "@/db";
import { KONTAK } from "@/lib/navigasi";
import { formatTanggal } from "@/lib/publik/format";
import { normalkanKodeSertifikat } from "@/lib/sertifikat/aturan";
import { sertifikatDenganKode } from "@/lib/sertifikat/layanan";
import { FormVerifikasi } from "../form-verifikasi";

export const metadata: Metadata = { title: "Verifikasi sertifikat", robots: { index: false } };

function TidakDitemukan() {
  return (
    <KartuHasil nada="bahaya" sudut="kanan-atas" judul="Kode tidak ditemukan." ikon className="max-w-[560px]">
      <p className="mt-4 text-[1.0625rem] leading-relaxed text-tinta-lembut">
        Periksa kembali penulisan kode. Jika kode sudah benar dan tetap tidak ditemukan, sertifikat itu mungkin tidak diterbitkan INAPR. Laporkan ke{" "}
        {KONTAK.email}.
      </p>
      <TombolTautan href="/sertifikat" varian="outline" className="mt-6">
        Coba kode lain
      </TombolTautan>
    </KartuHasil>
  );
}

async function Hasil({ params }: { params: PageProps<"/sertifikat/[kode]">["params"] }) {
  await connection();
  const { kode: mentah } = await params;
  let asli = mentah;
  try {
    asli = decodeURIComponent(mentah);
  } catch {
    // biarkan apa adanya; kode yang rusak berujung "tidak ditemukan"
  }
  const kode = normalkanKodeSertifikat(asli);
  if (kode && kode !== asli) redirect(`/sertifikat/${kode}`);

  // H3: hanya nama, kegiatan, tanggal, dan keabsahan. Kode yang tidak ada: pesan tanpa detail lain.
  const d = kode ? await sertifikatDenganKode(getDb(), kode) : null;
  return (
    <>
      <div className="mt-8">
        <FormVerifikasi kode={kode ?? asli.slice(0, 40)} />
      </div>
      <div className="mt-[50px]">
        {d ? (
          <KartuHasil nada="sukses" sudut="kiri-atas" judul="Sertifikat ini sah." ikon className="max-w-[600px]">
            <BarisData
              baris={[
                ["Nama", d.nama],
                ["Kegiatan", d.judulKegiatan],
                ["Tanggal", formatTanggal(d.tanggalKegiatan)],
                ["Kode", <span key="kode" className="font-mono">{d.kode}</span>],
              ]}
            />
            <p className="mt-5 text-[0.9375rem] text-sukses-tua">Hanya nama, kegiatan, dan tanggal yang ditampilkan.</p>
          </KartuHasil>
        ) : (
          <TidakDitemukan />
        )}
      </div>
    </>
  );
}

/** Hasil verifikasi sertifikat (H3). Tujuan QR di PDF sertifikat. */
export default function HalamanHasilVerifikasi({ params }: PageProps<"/sertifikat/[kode]">) {
  return (
    <div className={KELAS_HALAMAN}>
      <KepalaHalaman eyebrow="Sertifikat" judul="Verifikasi sertifikat" deskripsi="Siapa pun bisa memeriksa apakah sertifikat INAPR asli." />
      <Suspense fallback={<Memuat tinggi="h-[600px]" className="mt-8 max-w-[700px]" />}>
        <Hasil params={params} />
      </Suspense>
    </div>
  );
}

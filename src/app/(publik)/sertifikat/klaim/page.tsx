import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { KELAS_HALAMAN, KepalaHalaman, Memuat } from "@/components/publik";
import { getDb } from "@/db";
import { formatTglBulan } from "@/lib/publik/format";
import { kegiatanBisaDiklaim } from "@/lib/sertifikat/layanan";
import { FormKlaim } from "./form-klaim";

/**
 * Server action di halaman ini membuat PDF (kartu, surat sambutan, atau sertifikat) dan mengirim email berlampiran;
 * di hosting serverless batas waktu action mengikuti halaman.
 */
export const maxDuration = 30;

export const metadata: Metadata = {
  title: "Klaim sertifikat",
  description: "Anggota INAPR yang hadir di webinar bisa mengklaim sertifikat kehadiran di sini.",
  alternates: { canonical: "/sertifikat/klaim" },
};

async function Formulir() {
  await connection();
  const daftar = await kegiatanBisaDiklaim(getDb());
  return <FormKlaim opsi={daftar.map((k) => ({ nilai: String(k.id), label: `${k.judul} · ${formatTglBulan(k.mulai)}` }))} />;
}

/** Klaim sertifikat (N6). */
export default function HalamanKlaim() {
  return (
    <div className={KELAS_HALAMAN}>
      <KepalaHalaman eyebrow="Sertifikat" judul="Klaim sertifikat" deskripsi="Masukkan email yang kamu pakai saat mendaftar webinar." />
      <Suspense fallback={<Memuat tinggi="h-[320px]" className="mt-8 max-w-[780px]" />}>
        <Formulir />
      </Suspense>
    </div>
  );
}

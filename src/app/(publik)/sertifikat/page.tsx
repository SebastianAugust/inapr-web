import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { KELAS_HALAMAN, KepalaHalaman } from "@/components/publik";
import { FormVerifikasi } from "./form-verifikasi";

export const metadata: Metadata = {
  title: "Verifikasi sertifikat",
  description: "Siapa pun bisa memeriksa apakah sertifikat INAPR asli.",
  alternates: { canonical: "/sertifikat" },
};

/** Formulir GET "?kode=" diteruskan ke halaman hasil /sertifikat/[kode]. */
async function Terus({ searchParams }: { searchParams: PageProps<"/sertifikat">["searchParams"] }) {
  const sp = await searchParams;
  const kode = typeof sp.kode === "string" ? sp.kode.trim().slice(0, 64) : "";
  if (kode) redirect(`/sertifikat/${encodeURIComponent(kode)}`);
  return null;
}

/** Verifikasi sertifikat (H3), tanpa hasil. */
export default function HalamanVerifikasi({ searchParams }: PageProps<"/sertifikat">) {
  return (
    <div className={KELAS_HALAMAN}>
      <KepalaHalaman eyebrow="Sertifikat" judul="Verifikasi sertifikat" deskripsi="Siapa pun bisa memeriksa apakah sertifikat INAPR asli." />
      <div className="mt-8">
        <FormVerifikasi />
      </div>
      <Suspense>
        <Terus searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

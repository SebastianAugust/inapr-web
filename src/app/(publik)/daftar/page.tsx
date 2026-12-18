import type { Metadata } from "next";
import { Suspense } from "react";
import { Memuat } from "@/components/publik";
import { ambilPengaturanDaftar } from "@/lib/pendaftaran/data";
import { FormDaftar } from "./form-daftar";

export const metadata: Metadata = {
  title: "Daftar anggota",
  description: "Daftar jadi anggota INAPR dalam empat langkah: data diri, profil, pembayaran, lalu tinjau dan kirim.",
  alternates: { canonical: "/daftar" },
};

async function Formulir() {
  const p = await ambilPengaturanDaftar();
  return <FormDaftar pengaturan={p} />;
}

/** Daftar anggota (N7, N1, N2, N8). */
export default function HalamanDaftar() {
  return (
    <div className="wadah pt-8 pb-16 lg:pt-[62px] lg:pb-[100px]">
      <div className="max-lg:sr-only">
        <p className="eyebrow text-teks-terang">Keanggotaan INAPR</p>
        <h1 className="mt-2 text-[2.75rem] leading-[1.05] font-semibold tracking-[-0.02em] text-teks-terang lg:text-tampilan">
          Daftar jadi anggota
        </h1>
      </div>
      <Suspense fallback={<Memuat tinggi="h-[900px]" className="mt-8" />}>
        <Formulir />
      </Suspense>
    </div>
  );
}

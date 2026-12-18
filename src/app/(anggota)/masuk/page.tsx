import type { Metadata } from "next";
import { Suspense } from "react";
import { PublikShell } from "@/components/layout";
import { FormMasuk } from "./form-masuk";

export const metadata: Metadata = {
  title: "Masuk anggota",
  description: "Masuk ke halaman anggota INAPR dengan tautan dan kode yang dikirim ke email.",
  alternates: { canonical: "/masuk" },
  robots: { index: false },
};

/** Masuk anggota (H1). */
export default function HalamanMasuk() {
  return (
    <PublikShell>
      <div className="wadah pt-10 pb-16 lg:pt-[62px] lg:pb-[100px]">
        <p className="eyebrow text-teks-terang">Anggota</p>
        <h1 className="mt-2 text-[2.75rem] leading-[1.05] font-semibold tracking-[-0.02em] text-teks-terang lg:text-tampilan">Masuk anggota</h1>
        <p className="mt-3 text-[1.0625rem] text-teks-terang lg:text-[1.1875rem]">Untuk mengunduh kartu, sertifikat, dan memperbarui profil.</p>
        <div className="mt-8 lg:mt-[34px]">
          <Suspense>
            <FormMasuk />
          </Suspense>
        </div>
      </div>
    </PublikShell>
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { RemahRoti } from "@/components/admin";
import { KELAS_KARTU_ROSE, KepalaDetail } from "@/components/admin/detail";
import { PanelAdmin } from "../../panel";
import { tambahAnggota } from "../actions";
import { FormAnggota } from "../form-anggota";

export const metadata: Metadata = { title: "Tambah anggota manual", robots: { index: false, follow: false } };

/** B5 "Tambah anggota manual". */
export default function HalamanTambahAnggota() {
  return (
    <Suspense>
      <PanelAdmin
        aktif="anggota"
        isi={() => (
          <>
            <RemahRoti item={[{ label: "Anggota", href: "/admin/anggota" }, { label: "Tambah anggota manual" }]} />
            <KepalaDetail eyebrow="Anggota" judul="Tambah anggota manual" />
            <section aria-label="Data anggota baru" className={`${KELAS_KARTU_ROSE} mt-7 max-w-[640px]`}>
              <p className="mb-6 text-[0.9375rem] text-teks-sekunder">
                Anggota langsung disetujui: nomor anggota terbit hari ini, masa berlaku dihitung otomatis, pembayaran dicatat
                lunas, dan email sambutan dikirim.
              </p>
              <FormAnggota aksi={tambahAnggota} labelKirim="Tambah anggota" />
            </section>
          </>
        )}
      />
    </Suspense>
  );
}

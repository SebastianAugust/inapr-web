import type { Metadata } from "next";
import { Suspense } from "react";
import { PengantarAdmin } from "../bagian";
import { FormMasukAdmin } from "./form-masuk-admin";

export const metadata: Metadata = { title: "Masuk admin" };

/** Admin masuk (A1). */
export default function HalamanMasukAdmin() {
  return (
    <>
      <PengantarAdmin
        judul={
          <>
            Satu keping
            <br />
            demi satu keping.
          </>
        }
        deskripsi="Periksa pendaftaran, catat kehadiran, dan terbitkan kartu serta sertifikat anggota."
      />
      <Suspense>
        <FormMasukAdmin />
      </Suspense>
    </>
  );
}

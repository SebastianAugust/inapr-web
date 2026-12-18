"use client";

import { IsiGalat } from "@/components/galat";
import { PublikShell } from "@/components/layout/publik-shell";

/** Galat di luar grup publik (mis. halaman anggota): halaman penuh dengan kerangka publik. */
export default function Galat({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <PublikShell>
      <IsiGalat error={error} retry={retry} />
    </PublikShell>
  );
}

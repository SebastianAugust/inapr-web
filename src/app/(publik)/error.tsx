"use client";

import { IsiGalat } from "@/components/galat";

/** Galat di halaman publik: tampil di dalam PublikShell dari layout grup. */
export default function GalatPublik({ error, retry }: { error: unknown; retry: () => void }) {
  return <IsiGalat error={error} retry={retry} />;
}

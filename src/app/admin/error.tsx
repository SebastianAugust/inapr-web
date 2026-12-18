"use client";

import { IsiGalat } from "@/components/galat";

/** Galat di panel admin. Kerangka admin tidak dipakai karena butuh sesi dari server. */
export default function GalatAdmin({ error, retry }: { error: unknown; retry: () => void }) {
  return (
    <main className="min-h-dvh bg-[image:var(--latar-publik)]">
      <IsiGalat error={error} retry={retry} kembali={{ href: "/admin", label: "Ke ringkasan admin" }} />
    </main>
  );
}

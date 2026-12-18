"use client";

import { useSyncExternalStore } from "react";
import { KUNCI_TERKIRIM } from "@/lib/pendaftaran/draf";
import { HARI_KERJA_PERIKSA } from "@/lib/pendaftaran/teks";

type Ringkasan = { sapaan: string; email: string };

function baca(): string | null {
  return sessionStorage.getItem(KUNCI_TERKIRIM);
}
const langganan = () => () => {};

function urai(json: string | null): Ringkasan | null {
  if (!json) return null;
  try {
    const v = JSON.parse(json) as unknown;
    if (v && typeof v === "object" && typeof (v as Ringkasan).sapaan === "string" && typeof (v as Ringkasan).email === "string") {
      return { sapaan: (v as Ringkasan).sapaan.slice(0, 80), email: (v as Ringkasan).email.slice(0, 254) };
    }
  } catch {}
  return null;
}

/** Paragraf N3 dengan nama dan email dari pengiriman barusan (sessionStorage); tanpa data, teks umum. */
export function ParagrafTerkirim() {
  const r = urai(useSyncExternalStore(langganan, baca, () => null));
  return (
    <p className="mt-4 max-w-[640px] text-[1.125rem] leading-relaxed text-tinta-lembut">
      Terima kasih{r ? `, ${r.sapaan}` : ""}. Pengurus akan memeriksa bukti pembayaranmu dalam {HARI_KERJA_PERIKSA} hari kerja.
      Setelah disetujui, kartu anggota dan surat sambutan dikirim ke{" "}
      {r ? <strong className="font-semibold text-tinta">{r.email}</strong> : "email yang kamu daftarkan"}.
    </p>
  );
}

"use client";

import { useEffect } from "react";
import { PuzzlePiece } from "@/components/puzzle";
import { Tombol, TombolTautan } from "@/components/ui/tombol";

/** Kode rujukan galat server (digest) bila ada; dipakai pengurus untuk mencocokkan log server. */
function kodeGalat(error: unknown): string | null {
  if (error && typeof error === "object" && "digest" in error && typeof error.digest === "string") return error.digest;
  return null;
}

/**
 * Isi halaman galat (error boundary): bentuk keping seperti 404 (G10), bahasa ramah, tombol coba lagi.
 * Pesan asli galat tidak ditampilkan (bisa berisi detail server); hanya kode rujukan.
 */
export function IsiGalat({ error, retry, kembali = { href: "/", label: "Kembali ke beranda" } }: { error: unknown; retry: () => void; kembali?: { href: string; label: string } }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const kode = kodeGalat(error);
  return (
    <div className="wadah flex justify-center pt-12 pb-20 lg:pt-[122px] lg:pb-[130px]">
      <PuzzlePiece warna={1} sudut="kiri-atas" className="w-full max-w-[760px]" kelasIsi="text-tinta lg:p-12!">
        <div role="alert">
          <p className="eyebrow text-crimson">Terjadi gangguan</p>
          <h1 className="mt-4 text-[2rem] leading-tight font-semibold tracking-[-0.01em] lg:text-[2.625rem]">Halaman ini gagal dimuat.</h1>
          <p className="mt-3 text-[1.0625rem] leading-relaxed text-tinta-lembut lg:text-[1.125rem]">
            Maaf, ada gangguan di server kami. Coba muat ulang sebentar lagi. Bila masih gagal, hubungi sekretariat INAPR
            {kode ? " dan sebutkan kode di bawah." : "."}
          </p>
          {kode && <p className="mt-3 font-mono text-[0.875rem] text-teks-sekunder">Kode: {kode}</p>}
        </div>
        <div className="mt-7 flex flex-wrap gap-3.5">
          <Tombol type="button" onClick={() => retry()}>
            Coba lagi
          </Tombol>
          <TombolTautan href={kembali.href} varian="outline">
            {kembali.label}
          </TombolTautan>
        </div>
      </PuzzlePiece>
    </div>
  );
}

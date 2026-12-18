"use client";

import "./globals.css";

/**
 * Galat di layout akar: menggantikan seluruh dokumen, jadi html/body ditulis sendiri. Sengaja sederhana (tanpa
 * komponen bersama) supaya tetap tampil walau bagian lain aplikasi bermasalah.
 */
export default function GalatGlobal({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="id">
      <body className="flex min-h-dvh items-center justify-center bg-[image:var(--latar-publik)] p-6 font-sans text-tinta">
        <title>Terjadi gangguan · INAPR</title>
        <div role="alert" className="w-full max-w-[640px] rounded-[12px] rounded-tl-[28px] bg-rose-muda p-8">
          <p className="eyebrow text-crimson">Terjadi gangguan</p>
          <h1 className="mt-3 text-[2rem] leading-tight font-semibold">Situs INAPR sedang bermasalah.</h1>
          <p className="mt-3 text-[1.0625rem] leading-relaxed text-tinta-lembut">Coba muat ulang beberapa saat lagi.</p>
          <button type="button" onClick={() => retry()} className="mt-6 inline-flex min-h-12 items-center rounded-full bg-tinta px-7 font-semibold text-rose-muda">
            Coba lagi
          </button>
        </div>
      </body>
    </html>
  );
}

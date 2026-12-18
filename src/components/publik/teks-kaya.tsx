// Render markdown sederhana (src/lib/publik/isi.ts) menjadi elemen React. Tanpa dangerouslySetInnerHTML: semua teks
// di-escape React, dan tautan hanya yang lolos tautanAman. Dipakai halaman publik dan pratinjau berita admin (B7).
import { Fragment, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { uraiInline, uraiIsi, type Inline } from "@/lib/publik/isi";

function renderInline(isi: Inline[]): ReactNode {
  return isi.map((x, i) => {
    switch (x.jenis) {
      case "teks":
        return <Fragment key={i}>{x.teks}</Fragment>;
      case "tebal":
        return (
          <strong key={i} className="font-semibold text-tinta">
            {renderInline(x.isi)}
          </strong>
        );
      case "miring":
        return <em key={i}>{renderInline(x.isi)}</em>;
      case "tautan": {
        const luar = /^https?:\/\//i.test(x.href);
        return (
          <a
            key={i}
            href={x.href}
            className="font-semibold text-crimson underline decoration-1 underline-offset-4 hover:text-crimson-tua"
            {...(luar ? { target: "_blank", rel: "noopener noreferrer" } : {})}
          >
            {renderInline(x.isi)}
          </a>
        );
      }
    }
  });
}

/** Teks satu blok dengan **tebal**, *miring*, dan tautan. */
export function TeksInline({ teks }: { teks: string }) {
  return <>{renderInline(uraiInline(teks))}</>;
}

const KUTIPAN_BAWAAN = "border-l-4 border-crimson pl-5 whitespace-pre-line text-tinta";

/**
 * Seluruh isi: paragraf, kutipan, dan daftar. `kelasKutipan` MENGGANTI (bukan menambah) gaya kutipan bawaan, mis. kutipan
 * besar artikel G9; kelas Tailwind yang bertabrakan tidak bisa saling menimpa.
 */
export function IsiKaya({ teks, kelasKutipan, className }: { teks: string | null | undefined; kelasKutipan?: string; className?: string }) {
  const blok = uraiIsi(teks);
  if (blok.length === 0) return null;
  return (
    <div className={cn("space-y-3", className)}>
      {blok.map((b, i) =>
        b.jenis === "kutipan" ? (
          <blockquote key={i} className={kelasKutipan ?? KUTIPAN_BAWAAN}>
            <TeksInline teks={b.teks} />
          </blockquote>
        ) : b.jenis === "daftar" ? (
          <ul key={i} className="list-disc space-y-1 pl-6 marker:text-crimson">
            {b.butir.map((t, j) => (
              <li key={j}>
                <TeksInline teks={t} />
              </li>
            ))}
          </ul>
        ) : (
          <p key={i} className="whitespace-pre-line">
            <TeksInline teks={b.teks} />
          </p>
        ),
      )}
    </div>
  );
}

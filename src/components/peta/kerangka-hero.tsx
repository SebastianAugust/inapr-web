"use client";

import { useState, type ReactNode } from "react";
import { PETA_LEBAR } from "./data";
import s from "./peta.module.css";

export type TitikLabel = { id: string; nama: string; x: number; y: number };

const TINGGI_LABEL = 26;
const LEBAR_HURUF = 8.8;

/**
 * Kerangka SVG peta hero yang interaktif. Pulau (server-render, `[data-pulau-id]`) dikirim lewat `children`;
 * di sini hanya ada pelacak pulau aktif (hover atau fokus keyboard) dan labelnya, lewat delegasi event.
 * Label digambar paling akhir supaya selalu di atas pulau lain. Tanpa JavaScript peta tetap terlihat penuh.
 */
export function KerangkaPetaHero({
  titik,
  viewBox,
  className,
  children,
}: {
  titik: TitikLabel[];
  viewBox: string;
  className?: string;
  children: ReactNode;
}) {
  const [aktif, setAktif] = useState<string | null>(null);
  const pulauDi = (sasaran: EventTarget) => (sasaran as Element).closest?.("[data-pulau-id]")?.getAttribute("data-pulau-id") ?? null;
  const t = titik.find((p) => p.id === aktif);

  return (
    <svg
      viewBox={viewBox}
      role="group"
      aria-label="Peta Indonesia per pulau besar"
      data-peta="hero"
      className={className}
      onPointerOver={(e) => setAktif(pulauDi(e.target))}
      onPointerLeave={() => setAktif(null)}
      onFocus={(e) => setAktif(pulauDi(e.target))}
      onBlur={() => setAktif(null)}
    >
      {children}
      {t && <LabelPulau t={t} />}
    </svg>
  );
}

function LabelPulau({ t }: { t: TitikLabel }) {
  const lebar = t.nama.length * LEBAR_HURUF + 24;
  // Jaga label tetap di dalam bidang gambar.
  const x = Math.min(Math.max(t.x, lebar / 2 + 2), PETA_LEBAR + 18 - lebar / 2);
  const y = Math.max(t.y - 22, TINGGI_LABEL / 2 + 2);
  return (
    <g transform={`translate(${x} ${y})`} data-label-pulau={t.id} pointerEvents="none" aria-hidden="true">
      <g className={s.label}>
        <rect x={-lebar / 2} y={-TINGGI_LABEL / 2} width={lebar} height={TINGGI_LABEL} rx={3} fill="#2a1420" stroke="#ffe9ee" strokeWidth={1.5} />
        <text x={0} y={5.5} textAnchor="middle" fontSize={15} fontWeight={600} fill="#ffe9ee" style={{ fontFamily: "var(--font-sans)" }}>
          {t.nama}
        </text>
      </g>
    </g>
  );
}

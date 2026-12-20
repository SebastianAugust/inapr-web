import { useId } from "react";
import { cn } from "@/lib/cn";
import { KISI, PETA_LEBAR, PETA_TINGGI, PULAU, type PulauId } from "./data";
import { KerangkaPetaHero, type TitikLabel } from "./kerangka-hero";
import gerak from "./peta.module.css";
import { pusatPulau } from "./pusat";

export type { PulauId };
export const DAFTAR_PULAU = PULAU.map((p) => ({ id: p.id, nama: p.nama }));

/**
 * Sorotan peta per langkah formulir pendaftaran (K1: langkah 1 hanya Sumatra; N8: langkah 4 semua).
 * Keping bertambah seiring langkah, seperti puzzle yang makin lengkap.
 */
export const SOROTAN_LANGKAH: Record<1 | 2 | 3 | 4, PulauId[] | "semua"> = {
  1: ["sumatra"],
  2: ["sumatra", "jawa", "kalimantan"],
  3: ["sumatra", "jawa", "kalimantan", "sulawesi", "nusa-tenggara"],
  4: "semua",
};

const WARNA = {
  sorot: { isi: "#ffe9ee", sisi: "#b98593", garis: "rgb(126 34 54 / 0.32)" },
  redup: { isi: "#5a1628", sisi: "#36091a", garis: "rgb(255 209 220 / 0.16)" },
};

type PetaPuzzleProps = {
  /** Pulau yang disorot (warna rose). Bawaan: semua. */
  sorotan?: PulauId[] | "semua";
  /** Teks alternatif. */
  label?: string;
  className?: string;
};

/**
 * Peta Indonesia bergaya puzzle: tiap pulau besar satu keping berwarna rose, dengan garis jigsaw
 * dan ketebalan (sisi bawah) supaya tampak timbul. Dipakai di beranda dan formulir pendaftaran
 * langkah 1-4 saja (bukan 404, bukan "Pendaftaran terkirim").
 */
export function PetaPuzzle({ sorotan = "semua", label = "Peta Indonesia", className }: PetaPuzzleProps) {
  const id = useId().replace(/:/g, "");
  const disorot = (p: PulauId) => sorotan === "semua" || sorotan.includes(p);
  const kelompok = {
    sorot: PULAU.filter((p) => disorot(p.id)),
    redup: PULAU.filter((p) => !disorot(p.id)),
  };

  return (
    <svg
      viewBox={`-4 -4 ${PETA_LEBAR + 16} ${PETA_TINGGI + 20}`}
      role="img"
      aria-label={label}
      className={cn("block h-auto w-full", className)}
    >
      <defs>
        {(["sorot", "redup"] as const).map((k) => (
          <clipPath key={k} id={`${id}-${k}`}>
            {kelompok[k].map((p) => (
              <path key={p.id} d={p.d} />
            ))}
          </clipPath>
        ))}
      </defs>
      {(["redup", "sorot"] as const).map((k) =>
        kelompok[k].length === 0 ? null : (
          <g key={k} data-kelompok={k}>
            {/* ketebalan keping */}
            <g transform="translate(3 6)" fill={WARNA[k].sisi}>
              {kelompok[k].map((p) => (
                <path key={p.id} d={p.d} />
              ))}
            </g>
            <g fill={WARNA[k].isi} stroke={WARNA[k].garis} strokeWidth={1} vectorEffect="non-scaling-stroke">
              {kelompok[k].map((p) => (
                <path key={p.id} d={p.d} data-pulau={p.id} vectorEffect="non-scaling-stroke">
                  <title>{p.nama}</title>
                </path>
              ))}
            </g>
            <path
              d={KISI}
              clipPath={`url(#${id}-${k})`}
              fill="none"
              stroke={WARNA[k].garis}
              strokeWidth={1}
              vectorEffect="non-scaling-stroke"
            />
          </g>
        ),
      )}
    </svg>
  );
}

/** Titik label tiap pulau (dihitung sekali dari data peta). */
const TITIK_LABEL: TitikLabel[] = PULAU.map((p) => ({ id: p.id, nama: p.nama, ...pusatPulau(p.d) }));

/**
 * Peta hero beranda (P3): keping rose bergradasi (terang di barat laut, lebih pekat ke tenggara), garis jigsaw
 * tipis di atas daratan, dan bayangan jatuh ke kanan bawah. Tanpa animasi atau JavaScript peta tetap terlihat penuh.
 * Gerak mikro: tiap pulau bisa difokus dengan keyboard; saat hover atau fokus pulau terangkat tipis, menyala rose,
 * dan labelnya tampil (peta.module.css, kerangka-hero.tsx). Data peta hanya sampai tingkat pulau besar.
 */
export function PetaHero({ className }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <KerangkaPetaHero
      titik={TITIK_LABEL}
      viewBox={`-4 -4 ${PETA_LEBAR + 24} ${PETA_TINGGI + 28}`}
      className={cn("block h-auto w-full overflow-visible", className)}
    >
      <defs>
        <linearGradient id={`${id}-warna`} gradientUnits="userSpaceOnUse" x1="0" y1="0" x2={PETA_LEBAR} y2={PETA_TINGGI}>
          <stop offset="0" stopColor="#ffeef2" />
          <stop offset="0.45" stopColor="#f9d3dd" />
          <stop offset="1" stopColor="#eeaabd" />
        </linearGradient>
        <filter id={`${id}-bayang`} x="-5%" y="-5%" width="115%" height="120%">
          <feGaussianBlur stdDeviation="0.5" />
        </filter>
        <clipPath id={`${id}-darat`}>
          {PULAU.map((p) => (
            <path key={p.id} d={p.d} />
          ))}
        </clipPath>
      </defs>
      <g transform="translate(7 8)" fill="#4a0f20" fillOpacity={0.55} filter={`url(#${id}-bayang)`}>
        {PULAU.map((p) => (
          <path key={p.id} d={p.d} />
        ))}
      </g>
      {PULAU.map((p) => (
        <g key={p.id} className={gerak.pulau} data-pulau-id={p.id} role="img" aria-label={p.nama} tabIndex={0}>
          <path d={p.d} data-pulau={p.id} fill={`url(#${id}-warna)`} />
          <path d={p.d} className={gerak.nyala} fill="#ffd1dc" stroke="#ffe9ee" strokeWidth={2} vectorEffect="non-scaling-stroke" />
          <path d={p.d} className={gerak.cincin} fill="transparent" stroke="#ffffff" strokeWidth={3} vectorEffect="non-scaling-stroke" />
        </g>
      ))}
      <path
        d={KISI}
        clipPath={`url(#${id}-darat)`}
        fill="none"
        stroke="rgb(126 34 54 / 0.3)"
        strokeWidth={0.9}
        vectorEffect="non-scaling-stroke"
        pointerEvents="none"
      />
    </KerangkaPetaHero>
  );
}

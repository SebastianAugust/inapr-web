import { useId } from "react";
import { cn } from "@/lib/cn";
import { KISI, PETA_LEBAR, PETA_TINGGI, PULAU, type PulauId } from "./data";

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

/**
 * Siluet Indonesia polos untuk hero beranda (P3): satu warna gelap transparan, tanpa garis puzzle.
 * Dekoratif, jadi disembunyikan dari pembaca layar.
 */
export function PetaSiluet({ className }: { className?: string }) {
  return (
    <svg
      viewBox={`0 0 ${PETA_LEBAR} ${PETA_TINGGI}`}
      aria-hidden="true"
      focusable="false"
      className={cn("block h-auto w-full", className)}
    >
      <g fill="#4a0f20" fillOpacity={0.55}>
        {PULAU.map((p) => (
          <path key={p.id} d={p.d} />
        ))}
      </g>
    </svg>
  );
}

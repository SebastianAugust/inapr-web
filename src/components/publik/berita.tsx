// Kartu berita bersama untuk /berita (G5) dan artikel (G9).
import Link from "next/link";
import { PuzzlePiece, type SudutBesar, type WarnaKeping } from "@/components/puzzle";
import type { BeritaRingkas } from "@/lib/publik/data";
import { bagianTanggal } from "@/lib/publik/format";
import { LABEL_KATEGORI_BERITA } from "@/lib/publik/label";
import { KELAS_TAUTAN_GARIS, Meta } from "./index";

export function metaBerita(b: Pick<BeritaRingkas, "kategori" | "terbitPada">, lengkap = false): string {
  const kategori = LABEL_KATEGORI_BERITA[b.kategori];
  if (!b.terbitPada) return kategori;
  const t = bagianTanggal(b.terbitPada);
  return lengkap ? `${kategori} · ${t.tgl} ${t.bulan} ${t.tahun}` : `${kategori} · ${t.tgl} ${t.bulanPendek}`;
}

/** Kartu berita kecil: meta, judul, ringkasan (opsional), tautan Baca. */
export function KartuBerita({
  b,
  sudut,
  warna,
  ringkasan = true,
  className,
}: {
  b: BeritaRingkas;
  sudut: SudutBesar;
  warna: WarnaKeping;
  ringkasan?: boolean;
  className?: string;
}) {
  return (
    <PuzzlePiece sebagai="article" warna={warna} sudut={sudut} kartu className={className} kelasIsi="px-6! py-6! lg:px-[24px]! lg:py-[26px]!">
      <Meta className="text-teks-sekunder">{metaBerita(b)}</Meta>
      <h3 className="mt-1.5 text-[1.375rem] leading-snug font-semibold tracking-[-0.01em] text-tinta">{b.judul}</h3>
      {ringkasan && <p className="mt-1.5 text-[1rem] text-tinta-lembut">{b.ringkasan}</p>}
      <Link href={`/berita/${b.slug}`} className={`${KELAS_TAUTAN_GARIS} mt-3 text-[1rem] text-crimson`}>
        Baca<span className="sr-only">: {b.judul}</span>
      </Link>
    </PuzzlePiece>
  );
}

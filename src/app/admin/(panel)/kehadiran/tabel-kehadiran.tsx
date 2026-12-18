"use client";

import { useState, useTransition } from "react";
import { NamaDua, TabelKartu, type AksenBaris, type KolomKartu } from "@/components/admin";
import { PesanHasil } from "@/components/admin/formulir";
import { KELAS_TOMBOL_CRIMSON, KELAS_TOMBOL_GARIS } from "@/components/admin/kelas";
import { Pil, type NadaPil } from "@/components/ui/pil";
import { cn } from "@/lib/cn";
import { LABEL_STATUS_SERTIFIKAT, type StatusSertifikatPeserta } from "@/lib/sertifikat/aturan";
import { tandaiAksi, terbitkanAksi, type HasilKehadiran } from "./actions";

export type BarisKehadiran = {
  id: number;
  nama: string;
  email: string;
  anggota: boolean;
  telegram: boolean | null;
  hadir: boolean;
  sertifikat: StatusSertifikatPeserta;
};

const NADA_SERTIFIKAT: Record<StatusSertifikatPeserta, NadaPil> = { terbit: "sukses", menunggu: "peringatan", "tidak-berhak": "abu" };
const AKSEN: Record<StatusSertifikatPeserta, AksenBaris> = { terbit: "sukses", menunggu: "peringatan", "tidak-berhak": "netral" };

/** Saklar HADIR (B3). Kehadiran peserta yang sertifikatnya sudah terbit tidak bisa dibatalkan. */
function SaklarHadir({ b, sibuk, onUbah }: { b: BarisKehadiran; sibuk: boolean; onUbah: (hadir: boolean) => void }) {
  const terkunci = b.hadir && b.sertifikat === "terbit";
  return (
    <button
      type="button"
      role="switch"
      aria-checked={b.hadir}
      aria-label={`Hadir: ${b.nama}`}
      aria-disabled={terkunci || sibuk || undefined}
      title={terkunci ? "Sertifikat sudah terbit; kehadiran tidak bisa dibatalkan." : undefined}
      onClick={() => {
        if (!terkunci && !sibuk) onUbah(!b.hadir);
      }}
      className={cn(
        "relative inline-flex h-11 w-[60px] items-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-crimson",
        terkunci ? "cursor-not-allowed" : "cursor-pointer",
      )}
    >
      <span aria-hidden="true" className={cn("h-[28px] w-[52px] rounded-full transition-colors", b.hadir ? "bg-crimson" : "bg-tinta/20")} />
      <span
        aria-hidden="true"
        className={cn("absolute left-[3px] size-[22px] rounded-full bg-putih shadow-sm transition-transform", b.hadir && "translate-x-[24px]")}
      />
    </button>
  );
}

/**
 * Tabel peserta B3: saklar hadir per baris dan pilihan massal (Tandai hadir / tidak hadir). Tombol terbitkan dan
 * ekspor ada di kepala halaman.
 */
export function TabelKehadiran({ kegiatanId, baris }: { kegiatanId: number; baris: BarisKehadiran[] }) {
  const [pilih, setPilih] = useState<Set<number>>(new Set());
  const [hasil, setHasil] = useState<HasilKehadiran | null>(null);
  const [sibuk, mulai] = useTransition();

  const jalankan = (kerja: () => Promise<HasilKehadiran>, bersihkan = false) =>
    mulai(async () => {
      const h = await kerja();
      setHasil(h);
      if (bersihkan && h.status === "berhasil") setPilih(new Set());
    });

  const tandai = (ids: number[], hadir: boolean, bersihkan = false) => jalankan(() => tandaiAksi({ kegiatanId, pendaftarIds: ids, hadir }), bersihkan);

  const semuaTerpilih = baris.length > 0 && baris.every((b) => pilih.has(b.id));
  const ubahPilih = (id: number, ya: boolean) =>
    setPilih((s) => {
      const t = new Set(s);
      if (ya) t.add(id);
      else t.delete(id);
      return t;
    });

  const kolom: Array<KolomKartu<BarisKehadiran>> = [
    {
      kunci: "pilih",
      judul: (
        <label className="inline-flex min-h-11 cursor-pointer items-center">
          <input
            type="checkbox"
            checked={semuaTerpilih}
            onChange={(e) => setPilih(e.target.checked ? new Set(baris.map((b) => b.id)) : new Set())}
            className="size-5 accent-crimson"
          />
          <span className="sr-only">Pilih semua peserta yang tampil</span>
        </label>
      ),
      lebar: "44px",
      sel: (b) => (
        <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 lg:gap-0">
          <input type="checkbox" checked={pilih.has(b.id)} onChange={(e) => ubahPilih(b.id, e.target.checked)} className="size-5 accent-crimson" />
          <span className="sr-only">Pilih {b.nama}</span>
        </label>
      ),
    },
    { kunci: "peserta", judul: "Peserta", lebar: "minmax(0,1fr)", sel: (b) => <NamaDua nama={b.nama} bawah={b.email} /> },
    {
      kunci: "status",
      judul: "Status",
      lebar: "104px",
      sel: (b) => <Pil nada={b.anggota ? "sukses" : "abu"}>{b.anggota ? "Anggota" : "Umum"}</Pil>,
    },
    {
      kunci: "telegram",
      judul: "Telegram",
      lebar: "92px",
      sel: (b) => (
        <span className="text-teks-sekunder">
          <span className="lg:sr-only">Telegram: </span>
          {b.telegram === null ? "-" : b.telegram ? "Sudah" : "Belum"}
        </span>
      ),
    },
    { kunci: "hadir", judul: "Hadir", lebar: "76px", sel: (b) => (
        <span className="inline-flex items-center gap-3">
          <SaklarHadir b={b} sibuk={sibuk} onUbah={(h) => tandai([b.id], h)} />
          <span aria-hidden="true" className="text-teks-sekunder lg:hidden">
            {b.hadir ? "Hadir" : "Belum hadir"}
          </span>
        </span>
      ),
    },
    {
      kunci: "sertifikat",
      judul: "Sertifikat",
      lebar: "136px",
      rata: "kanan",
      sel: (b) => <Pil nada={NADA_SERTIFIKAT[b.sertifikat]}>{LABEL_STATUS_SERTIFIKAT[b.sertifikat]}</Pil>,
    },
  ];

  const jumlahPilih = pilih.size;
  return (
    <div className="mt-6">
      <div className="mb-4 flex flex-wrap items-center gap-3" aria-live="polite">
        <span className="text-[0.9375rem] text-teks-sekunder">{jumlahPilih > 0 ? `${jumlahPilih} peserta dipilih` : "Pilih peserta untuk menandai sekaligus."}</span>
        <button type="button" disabled={jumlahPilih === 0 || sibuk} onClick={() => tandai([...pilih], true, true)} className={cn(KELAS_TOMBOL_GARIS, "min-h-11 px-5 text-[0.9375rem]")}>
          Tandai hadir
        </button>
        <button type="button" disabled={jumlahPilih === 0 || sibuk} onClick={() => tandai([...pilih], false, true)} className={cn(KELAS_TOMBOL_GARIS, "min-h-11 px-5 text-[0.9375rem]")}>
          Tandai tidak hadir
        </button>
      </div>
      {hasil && (
        <div className="mb-4">
          <PesanHasil hasil={hasil} />
        </div>
      )}
      <TabelKartu
        kolom={kolom}
        baris={baris}
        kunciBaris={(b) => String(b.id)}
        aksen={(b) => AKSEN[b.sertifikat]}
        keterangan="Peserta, status, kehadiran, dan sertifikat"
        kosong="Belum ada peserta untuk filter ini."
      />
    </div>
  );
}

/** Tombol kepala halaman B3 (desktop): "Terbitkan untuk anggota yang hadir". */
export function TombolTerbitkan({ kegiatanId, menunggu }: { kegiatanId: number; menunggu: number }) {
  const [hasil, setHasil] = useState<HasilKehadiran | null>(null);
  const [sibuk, mulai] = useTransition();
  return (
    <div className="flex flex-col items-end gap-2">
      <button
        type="button"
        disabled={sibuk || menunggu === 0}
        onClick={() => mulai(async () => setHasil(await terbitkanAksi(kegiatanId)))}
        className={KELAS_TOMBOL_CRIMSON}
        title={menunggu === 0 ? "Tidak ada sertifikat yang menunggu." : undefined}
      >
        {sibuk ? "Menerbitkan…" : "Terbitkan untuk anggota yang hadir"}
      </button>
      {hasil && (
        <p role={hasil.status === "galat" ? "alert" : "status"} className={cn("text-[0.875rem] font-semibold", hasil.status === "galat" ? "text-bahaya-tua" : "text-sukses-tua")}>
          {hasil.pesan}
        </p>
      )}
    </div>
  );
}

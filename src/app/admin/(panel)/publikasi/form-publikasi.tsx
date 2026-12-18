"use client";

import { PesanHasil, PilihanPil, useFormAksi, type HasilForm } from "@/components/admin/formulir";
import { KELAS_TOMBOL_CRIMSON, KELAS_TOMBOL_GARIS } from "@/components/admin/kelas";
import { Input, KotakCentang } from "@/components/ui/field";
import { UnggahBerkas } from "@/components/ui/unggah-berkas";

export type NilaiPublikasi = {
  jenis: string;
  judul: string;
  penulis: string;
  tahun: string;
  doi: string;
  /** PDF sekarang: URL /media dan keterangan ukuran, bila ada. */
  pdf: { url: string; keterangan: string } | null;
};

/** Formulir kanan B8: tambah atau ubah publikasi. Validasi akhir di server (zod). */
export function FormPublikasi({
  aksi,
  id,
  filter,
  awal,
  jenis,
  batasByte,
}: {
  aksi: (sebelum: HasilForm | null, fd: FormData) => Promise<HasilForm>;
  id: number | null;
  filter?: string;
  awal: NilaiPublikasi;
  jenis: ReadonlyArray<{ nilai: string; label: string }>;
  batasByte: number;
}) {
  const { hasil, sedang, onSubmit } = useFormAksi(aksi);
  const g = hasil?.status === "galat" ? hasil.galat : undefined;
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
      {id !== null && <input type="hidden" name="id" value={id} />}
      {filter && <input type="hidden" name="filter" value={filter} />}
      <PilihanPil legenda="Jenis" name="jenis" pilihan={jenis} defaultValue={awal.jenis} galat={g?.jenis} />
      <Input name="judul" label="Judul" defaultValue={awal.judul} required maxLength={300} placeholder="Judul publikasi" autoComplete="off" galat={g?.judul} />
      <Input
        name="penulis"
        label="Penulis atau editor"
        defaultValue={awal.penulis}
        required
        maxLength={500}
        placeholder="Pisahkan dengan koma"
        autoComplete="off"
        galat={g?.penulis}
      />
      <div className="grid grid-cols-[minmax(0,138px)_minmax(0,1fr)] gap-5">
        <Input name="tahun" label="Tahun" inputMode="numeric" maxLength={4} defaultValue={awal.tahun} required autoComplete="off" galat={g?.tahun} />
        <Input name="doi" label="DOI" defaultValue={awal.doi} maxLength={400} placeholder="10.xxxx/xxxxx, opsional" autoComplete="off" galat={g?.doi} />
      </div>
      <div>
        <UnggahBerkas name="pdf" label="Berkas PDF" accept="application/pdf" batasByte={batasByte} galat={g?.pdf} />
        {awal.pdf && (
          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
            <a href={awal.pdf.url} target="_blank" rel="noopener" className="text-[0.9375rem] font-semibold text-crimson underline underline-offset-4">
              PDF sekarang ({awal.pdf.keterangan})
            </a>
            <KotakCentang name="hapusPdf" value="ya" label="Hapus PDF" />
          </div>
        )}
      </div>
      <PesanHasil hasil={hasil} />
      <div className="flex flex-wrap gap-3">
        <button type="submit" name="status" value="draf" disabled={sedang} className={KELAS_TOMBOL_GARIS}>
          Simpan draf
        </button>
        <button type="submit" name="status" value="terbit" disabled={sedang} className={KELAS_TOMBOL_CRIMSON}>
          {sedang ? "Menyimpan..." : "Terbitkan"}
        </button>
      </div>
    </form>
  );
}

"use client";

import { PesanHasil, PilihanPil, Saklar, useFormAksi, type HasilForm } from "@/components/admin/formulir";
import { KELAS_TOMBOL_CRIMSON, KELAS_TOMBOL_GARIS } from "@/components/admin/kelas";
import { Input, KotakCentang, Textarea } from "@/components/ui/field";
import { UnggahBerkas } from "@/components/ui/unggah-berkas";
import { kompresGambar } from "@/lib/kompresi-peramban";

export type NilaiKegiatan = {
  judul: string;
  jenis: string;
  tanggal: string;
  jam: string;
  lokasiAtauTautan: string;
  kuota: string;
  deskripsi: string;
  tampilDiBeranda: boolean;
  sertifikatAktif: boolean;
  /** URL gambar sekarang (/media/...), bila ada. */
  gambarUrl: string | null;
};

/** Formulir kanan B6: buat atau ubah kegiatan. Validasi akhir di server (zod). */
export function FormKegiatan({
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
  awal: NilaiKegiatan;
  jenis: ReadonlyArray<{ nilai: string; label: string }>;
  batasByte: number;
}) {
  const { hasil, sedang, onSubmit } = useFormAksi(aksi);
  const g = hasil?.status === "galat" ? hasil.galat : undefined;
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
      {id !== null && <input type="hidden" name="id" value={id} />}
      {filter && <input type="hidden" name="filter" value={filter} />}
      <Input name="judul" label="Judul" defaultValue={awal.judul} required maxLength={200} autoComplete="off" galat={g?.judul} />
      <PilihanPil legenda="Jenis" name="jenis" pilihan={jenis} defaultValue={awal.jenis} galat={g?.jenis} />
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,172px)] gap-5">
        <Input name="tanggal" label="Tanggal" type="date" defaultValue={awal.tanggal} required galat={g?.tanggal} />
        <Input name="jam" label="Jam (WIB)" type="time" defaultValue={awal.jam} required galat={g?.jam} />
      </div>
      <Input
        name="lokasiAtauTautan"
        label="Tempat atau tautan"
        defaultValue={awal.lokasiAtauTautan}
        maxLength={500}
        placeholder="Platform atau lokasi"
        autoComplete="off"
        galat={g?.lokasiAtauTautan}
      />
      <Input
        name="kuota"
        label="Kuota"
        inputMode="numeric"
        defaultValue={awal.kuota}
        placeholder="Jumlah peserta, kosongkan jika tanpa batas"
        autoComplete="off"
        galat={g?.kuota}
      />
      <Textarea name="deskripsi" label="Deskripsi" defaultValue={awal.deskripsi} rows={3} maxLength={20000} placeholder="Tulis deskripsi kegiatan" galat={g?.deskripsi} />
      <div>
        <UnggahBerkas
          name="gambar"
          label="Gambar kegiatan"
          accept="image/jpeg,image/png"
          batasByte={batasByte}
          prosesBerkas={(f) => kompresGambar(f)}
          galat={g?.gambar}
        />
        {awal.gambarUrl && (
          <div className="mt-3 flex items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element -- pratinjau kecil berkas unggahan */}
            <img src={awal.gambarUrl} alt="Gambar kegiatan sekarang" className="h-16 w-24 rounded-[8px] object-cover" />
            <KotakCentang name="hapusGambar" value="ya" label="Hapus gambar" />
          </div>
        )}
      </div>
      <Saklar name="tampilDiBeranda" label="Tampilkan di beranda" defaultChecked={awal.tampilDiBeranda} />
      <Saklar name="sertifikatAktif" label="Sertifikat untuk anggota yang hadir" defaultChecked={awal.sertifikatAktif} />
      <PesanHasil hasil={hasil} />
      <div className="flex flex-wrap gap-3">
        <button type="submit" name="status" value="draf" disabled={sedang} className={KELAS_TOMBOL_GARIS}>
          Simpan draf
        </button>
        <button type="submit" name="status" value="terbit" disabled={sedang} className={KELAS_TOMBOL_CRIMSON}>
          {sedang ? "Menyimpan..." : "Terbitkan"}
        </button>
      </div>
      <p className="-mt-2 text-[0.875rem] text-teks-sekunder">Kehadiran dan sertifikat diatur dari halaman Sertifikat.</p>
    </form>
  );
}

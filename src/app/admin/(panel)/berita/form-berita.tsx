"use client";

import { useState } from "react";
import { PesanHasil, PilihanPil, useFormAksi, type HasilForm } from "@/components/admin/formulir";
import { KELAS_TOMBOL_CRIMSON, KELAS_TOMBOL_GARIS } from "@/components/admin/kelas";
import { Input, KotakCentang, Select } from "@/components/ui/field";
import { UnggahBerkas } from "@/components/ui/unggah-berkas";
import { kompresGambar } from "@/lib/kompresi-peramban";
import { EditorIsi } from "./editor-isi";

export type NilaiBerita = {
  judul: string;
  kategori: string;
  isi: string;
  waktuTerbit: "sekarang" | "jadwal";
  tanggalTerbit: string;
  jamTerbit: string;
  sampulUrl: string | null;
};

/** Formulir kanan B7: tulis atau ubah berita. Validasi akhir di server (zod). */
export function FormBerita({
  aksi,
  id,
  filter,
  awal,
  kategori,
  batasByte,
}: {
  aksi: (sebelum: HasilForm | null, fd: FormData) => Promise<HasilForm>;
  id: number | null;
  filter?: string;
  awal: NilaiBerita;
  kategori: ReadonlyArray<{ nilai: string; label: string }>;
  batasByte: number;
}) {
  const { hasil, sedang, onSubmit } = useFormAksi(aksi);
  const [waktu, setWaktu] = useState(awal.waktuTerbit);
  const g = hasil?.status === "galat" ? hasil.galat : undefined;
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
      {id !== null && <input type="hidden" name="id" value={id} />}
      {filter && <input type="hidden" name="filter" value={filter} />}
      <Input name="judul" label="Judul" defaultValue={awal.judul} required maxLength={200} autoComplete="off" galat={g?.judul} />
      <PilihanPil legenda="Kategori" name="kategori" pilihan={kategori} defaultValue={awal.kategori} galat={g?.kategori} />
      <div>
        <UnggahBerkas
          name="sampul"
          label="Gambar sampul"
          accept="image/jpeg,image/png"
          batasByte={batasByte}
          prosesBerkas={(f) => kompresGambar(f)}
          galat={g?.sampul}
        />
        {awal.sampulUrl && (
          <div className="mt-3 flex items-center gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element -- pratinjau kecil berkas unggahan */}
            <img src={awal.sampulUrl} alt="Gambar sampul sekarang" className="h-16 w-24 rounded-[8px] object-cover" />
            <KotakCentang name="hapusSampul" value="ya" label="Hapus gambar sampul" />
          </div>
        )}
      </div>
      <EditorIsi name="isi" label="Isi berita" defaultValue={awal.isi} galat={g?.isi} />
      <div className="flex flex-col gap-4">
        <Select
          name="waktuTerbit"
          label="Terbitkan pada"
          value={waktu}
          onChange={(e) => setWaktu(e.target.value === "jadwal" ? "jadwal" : "sekarang")}
          opsi={[
            { nilai: "sekarang", label: "Sekarang" },
            { nilai: "jadwal", label: "Tanggal dan jam tertentu" },
          ]}
        />
        {waktu === "jadwal" && (
          <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,172px)] gap-5">
            <Input name="tanggalTerbit" label="Tanggal terbit" type="date" defaultValue={awal.tanggalTerbit} galat={g?.tanggalTerbit} />
            <Input name="jamTerbit" label="Jam (WIB)" type="time" defaultValue={awal.jamTerbit || "08:00"} />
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

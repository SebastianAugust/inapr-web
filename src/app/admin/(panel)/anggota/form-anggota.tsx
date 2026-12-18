"use client";

import { useActionState } from "react";
import { GrupPilihan, Input, KotakCentang, Textarea } from "@/components/ui/field";
import { KELAS_TOMBOL_CRIMSON } from "@/components/admin/kelas";
import { AREA_RISET_DAFTAR, PROFIL_MAKS } from "@/lib/pendaftaran/skema";
import type { HasilFormAnggota } from "./actions";

export type NilaiAnggota = {
  nama: string;
  email: string;
  institusi: string;
  telepon: string;
  areaRiset: string[];
  profilSingkat: string;
  tampilDiDirektori: boolean;
};

const KOSONG: NilaiAnggota = { nama: "", email: "", institusi: "", telepon: "", areaRiset: [], profilSingkat: "", tampilDiDirektori: true };

/** Formulir data anggota: ubah (detail anggota) atau tambah manual (B5). Validasi akhir di server (zod). */
export function FormAnggota({
  aksi,
  id,
  awal = KOSONG,
  labelKirim,
}: {
  aksi: (sebelum: HasilFormAnggota | null, fd: FormData) => Promise<HasilFormAnggota>;
  id?: number;
  awal?: NilaiAnggota;
  labelKirim: string;
}) {
  const [hasil, kirim, sedang] = useActionState(aksi, null);
  const g = hasil?.status === "galat" ? hasil.galat : undefined;
  return (
    <form action={kirim} noValidate className="flex flex-col gap-6">
      {id !== undefined && <input type="hidden" name="id" value={id} />}
      <Input name="nama" label="Nama lengkap dan gelar" defaultValue={awal.nama} required maxLength={150} autoComplete="off" galat={g?.nama} />
      <Input name="email" label="Email" type="email" defaultValue={awal.email} required maxLength={254} autoComplete="off" galat={g?.email} />
      <Input name="institusi" label="Asal institusi" defaultValue={awal.institusi} required maxLength={200} autoComplete="off" galat={g?.institusi} />
      <Input name="telepon" label="No. HP" type="tel" defaultValue={awal.telepon} required maxLength={32} autoComplete="off" galat={g?.telepon} />
      <GrupPilihan legenda="Area riset" galat={g?.areaRiset}>
        {AREA_RISET_DAFTAR.map((a, i) => (
          <KotakCentang key={a} id={`area-riset-${i}`} name="areaRiset" value={a} label={a} defaultChecked={awal.areaRiset.includes(a)} />
        ))}
      </GrupPilihan>
      <Textarea name="profilSingkat" label="Profil singkat" defaultValue={awal.profilSingkat} maxLength={PROFIL_MAKS} rows={3} galat={g?.profilSingkat} />
      <KotakCentang name="tampilDiDirektori" value="ya" label="Tampil di direktori anggota" defaultChecked={awal.tampilDiDirektori} />
      {hasil && (
        <p
          role={hasil.status === "galat" ? "alert" : "status"}
          className={`rounded-[12px] px-4 py-3 text-[0.9375rem] font-semibold ${hasil.status === "galat" ? "bg-bahaya-latar text-bahaya-tua" : "bg-sukses-latar text-sukses-tua"}`}
        >
          {hasil.pesan}
        </p>
      )}
      <div>
        <button type="submit" disabled={sedang} className={KELAS_TOMBOL_CRIMSON}>
          {sedang ? "Menyimpan..." : labelKirim}
        </button>
      </div>
    </form>
  );
}

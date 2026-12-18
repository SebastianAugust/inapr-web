"use client";

import { useActionState } from "react";
import { JudulKeping } from "@/components/publik";
import { Input, KotakCentang } from "@/components/ui/field";
import { Tombol } from "@/components/ui/tombol";
import { simpanProfilAksi, type HasilProfil } from "./actions";

type Awal = { nama: string; institusi: string; telepon: string; email: string; tampilDiDirektori: boolean };

/** H2 kartu "Data saya / Profil". Email hanya ditampilkan: email dipakai untuk masuk dan tidak diubah sendiri. */
export function FormProfil({ awal }: { awal: Awal }) {
  const [state, aksi, menunggu] = useActionState<HasilProfil, FormData>(simpanProfilAksi, { status: "awal" });
  const galat = state.status === "galat" ? (state.galat ?? {}) : {};
  return (
    <form action={aksi} noValidate>
      <JudulKeping eyebrow="Data saya" judul="Profil" />
      <div className="mt-6 grid gap-y-5">
        <Input name="nama" label="Nama lengkap" autoComplete="name" required maxLength={150} defaultValue={awal.nama} galat={galat.nama} />
        <Input name="institusi" label="Asal institusi" autoComplete="organization" required maxLength={200} defaultValue={awal.institusi} galat={galat.institusi} />
        <Input name="telepon" label="No. HP" type="tel" inputMode="tel" autoComplete="tel" required maxLength={20} defaultValue={awal.telepon} galat={galat.telepon} />
        <Input
          name="email"
          label="Email"
          type="email"
          defaultValue={awal.email}
          readOnly
          aria-readonly="true"
          petunjuk="Email dipakai untuk masuk. Hubungi sekretariat untuk menggantinya."
        />
        <KotakCentang name="tampilDiDirektori" value="1" label="Tampilkan nama dan institusi saya di direktori publik." defaultChecked={awal.tampilDiDirektori} />
      </div>
      <Tombol type="submit" className="mt-7" disabled={menunggu}>
        {menunggu ? "Menyimpan…" : "Simpan perubahan"}
      </Tombol>
      <p role="status" aria-live="polite" className={state.status === "galat" ? "mt-3 min-h-5 text-[0.875rem] font-semibold text-bahaya-tua" : "mt-3 min-h-5 text-[0.875rem] font-semibold text-sukses-tua"}>
        {state.status === "galat" ? state.pesan : state.status === "tersimpan" ? "Perubahan tersimpan." : ""}
      </p>
    </form>
  );
}

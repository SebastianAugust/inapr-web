"use client";

import { PesanHasil, PilihanPil, Saklar, useFormAksi, type HasilForm } from "@/components/admin/formulir";
import { KELAS_TOMBOL_CRIMSON } from "@/components/admin/kelas";
import { Input } from "@/components/ui/field";

type Aksi = (sebelum: HasilForm | null, fd: FormData) => Promise<HasilForm>;

const PERAN = [
  { nilai: "admin", label: "Pengurus" },
  { nilai: "superadmin", label: "Superadmin" },
] as const;

/** B11 "Undang pengurus": nama, email, peran. Tautan pembuatan kata sandi dikirim ke email. */
export function FormUndang({ aksi }: { aksi: Aksi }) {
  const { hasil, sedang, onSubmit } = useFormAksi(aksi);
  const g = hasil?.status === "galat" ? hasil.galat : undefined;
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
      <Input name="nama" label="Nama" required maxLength={150} autoComplete="off" galat={g?.nama} />
      <Input name="email" label="Email" type="email" required maxLength={254} autoComplete="off" galat={g?.email} />
      <PilihanPil legenda="Peran" name="peran" pilihan={PERAN} defaultValue="admin" galat={g?.peran} />
      <PesanHasil hasil={hasil} />
      <div>
        <button type="submit" disabled={sedang} className={KELAS_TOMBOL_CRIMSON}>
          {sedang ? "Mengirim..." : "Kirim undangan"}
        </button>
      </div>
    </form>
  );
}

/** B11 "Ubah": peran dan status aktif. Untuk akun sendiri kontrolnya dikunci (aturan juga dicek di server). */
export function FormUbahPengguna({ aksi, id, peran, aktif, diriSendiri }: { aksi: Aksi; id: number; peran: string; aktif: boolean; diriSendiri: boolean }) {
  const { hasil, sedang, onSubmit } = useFormAksi(aksi);
  const g = hasil?.status === "galat" ? hasil.galat : undefined;
  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-6">
      <input type="hidden" name="id" value={id} />
      <fieldset disabled={diriSendiri} className="flex flex-col gap-6 disabled:opacity-60">
        <PilihanPil legenda="Peran" name="peran" pilihan={PERAN} defaultValue={peran === "superadmin" ? "superadmin" : "admin"} galat={g?.peran} />
        <Saklar name="aktif" label="Akun aktif" defaultChecked={aktif} petunjuk="Akun nonaktif tidak bisa masuk, dan sesinya langsung diakhiri." />
      </fieldset>
      {diriSendiri && <p className="text-[0.875rem] text-teks-sekunder">Kamu tidak bisa menurunkan peran atau menonaktifkan akunmu sendiri.</p>}
      <PesanHasil hasil={hasil} />
      {!diriSendiri && (
        <div>
          <button type="submit" disabled={sedang} className={KELAS_TOMBOL_CRIMSON}>
            {sedang ? "Menyimpan..." : "Simpan perubahan"}
          </button>
        </div>
      )}
    </form>
  );
}

"use client";

import { useActionState } from "react";
import { KELAS_TOMBOL_CRIMSON, KELAS_TOMBOL_TOLAK } from "@/components/admin/kelas";
import { Input } from "@/components/ui/field";
import { putuskanPendaftaran, type HasilKeputusan } from "../actions";

/** B2 kartu "Keputusan": alasan (wajib bila ditolak), Setujui dan terbitkan, Tolak. */
export function FormKeputusan({ id }: { id: number }) {
  const [hasil, aksi, sedang] = useActionState<HasilKeputusan | null, FormData>(putuskanPendaftaran, null);
  return (
    <form action={aksi} noValidate>
      <input type="hidden" name="id" value={id} />
      <Input
        name="alasan"
        label="Alasan jika ditolak"
        placeholder="Ini dikirim ke pendaftar."
        maxLength={1000}
        autoComplete="off"
        galat={hasil?.galatAlasan}
        className="mt-6"
      />
      {hasil?.galat && (
        <p role="alert" className="mt-4 rounded-[12px] bg-bahaya-latar px-4 py-3 text-[0.9375rem] font-semibold text-bahaya-tua">
          {hasil.galat}
        </p>
      )}
      <div className="mt-6 flex flex-wrap gap-3">
        <button type="submit" name="keputusan" value="setujui" disabled={sedang} className={KELAS_TOMBOL_CRIMSON}>
          Setujui dan terbitkan
        </button>
        <button type="submit" name="keputusan" value="tolak" disabled={sedang} className={KELAS_TOMBOL_TOLAK}>
          Tolak
        </button>
      </div>
      <p className="mt-4 text-[0.875rem] text-teks-sekunder" aria-live="polite">
        {sedang ? "Menyimpan keputusan..." : "Kartu anggota dan surat sambutan dikirim otomatis ke email."}
      </p>
    </form>
  );
}

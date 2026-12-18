"use client";

import { useActionState } from "react";
import { Input, Textarea } from "@/components/ui/field";
import { Tombol } from "@/components/ui/tombol";
import { FIELD_HONEYPOT, LABEL_TOPIK, TOPIK, type HasilKontak } from "@/lib/publik/kontak";
import { kirimPesanKontak } from "./actions";

const AWAL: HasilKontak = { status: "awal" };

/** Formulir "Tulis untuk kami" (G7). */
export function FormKontak() {
  const [state, aksi, menunggu] = useActionState(kirimPesanKontak, AWAL);
  const galat = state.status === "galat" ? state.galat ?? {} : {};
  const nilai = state.status === "galat" ? state.nilai ?? {} : {};
  // Setelah terkirim, formulir dirender ulang kosong (key berubah).
  const kunci = state.status === "terkirim" ? "terkirim" : "isi";

  return (
    <form key={kunci} action={aksi} noValidate className="mt-5">
      <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
        <Input name="nama" label="Nama" autoComplete="name" required maxLength={150} defaultValue={nilai.nama} galat={galat.nama} />
        <Input
          name="email"
          type="email"
          label="Email"
          autoComplete="email"
          placeholder="nama@institusi.ac.id"
          required
          maxLength={254}
          defaultValue={nilai.email}
          galat={galat.email}
        />
      </div>

      <fieldset className="mt-5" aria-invalid={galat.topik ? true : undefined}>
        <legend className="text-[0.8125rem] font-semibold text-crimson">Topik</legend>
        <div className="mt-2.5 flex flex-wrap gap-2.5">
          {TOPIK.map((t) => (
            <label key={t} className="cursor-pointer">
              <input
                type="radio"
                name="topik"
                value={t}
                defaultChecked={(nilai.topik ?? "keanggotaan") === t}
                className="peer sr-only"
              />
              <span className="inline-flex min-h-11 items-center rounded-full border-2 border-crimson px-5 text-[0.9375rem] font-semibold text-tinta transition-colors peer-checked:bg-crimson peer-checked:text-putih peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-tinta hover:bg-crimson/[0.07] peer-checked:hover:bg-crimson">
                {LABEL_TOPIK[t]}
              </span>
            </label>
          ))}
        </div>
        {galat.topik && <p className="mt-1.5 text-[0.8125rem] font-semibold text-bahaya-tua">{galat.topik}</p>}
      </fieldset>

      <Textarea
        name="pesan"
        label="Pesan"
        placeholder="Tulis pesanmu di sini"
        rows={4}
        required
        maxLength={5000}
        defaultValue={nilai.pesan}
        galat={galat.pesan}
        className="mt-5"
      />

      {/* Honeypot: disembunyikan dari pengguna dan pembaca layar. */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor={`f-${FIELD_HONEYPOT}`}>Jangan diisi</label>
        <input id={`f-${FIELD_HONEYPOT}`} name={FIELD_HONEYPOT} type="text" tabIndex={-1} autoComplete="off" />
      </div>

      <Tombol type="submit" ukuran="kecil" className="mt-9 px-6" disabled={menunggu}>
        {menunggu ? "Mengirim…" : "Kirim pesan"}
      </Tombol>
      <p role="status" aria-live="polite" className="mt-3 text-[0.8125rem] text-teks-sekunder">
        {state.status === "terkirim" ? (
          <strong className="font-semibold text-sukses-tua">Pesan terkirim. Balasan dikirim ke email yang kamu isi.</strong>
        ) : state.status === "galat" ? (
          <strong className="font-semibold text-bahaya-tua">{state.pesan}</strong>
        ) : (
          "Balasan dikirim ke email yang kamu isi."
        )}
      </p>
    </form>
  );
}

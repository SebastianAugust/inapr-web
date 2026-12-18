"use client";

// Potongan formulir panel admin (B4, B6, B7, B8, B11): pengiriman Server Action tanpa mengosongkan isian saat galat,
// saklar (B6 "Tampilkan di beranda"), pil pilihan (B6 Jenis, B7 Kategori, B8 Jenis), pesan hasil, dan tombol hapus
// dua langkah (tanpa dialog peramban).
import { useActionState, useId, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { KELAS_TOMBOL_TOLAK } from "./kelas";

export type HasilForm<G extends string = string> = {
  status: "berhasil" | "galat";
  pesan: string;
  galat?: Partial<Record<G, string>>;
};

/**
 * Kirim formulir ke Server Action lewat transisi (bukan prop `action`), supaya React tidak mengosongkan isian
 * setelah kiriman: galat validasi tidak menghapus tulisan admin. Tombol pengirim (name/value) ikut terkirim.
 */
export function useFormAksi<H>(aksi: (sebelum: H | null, fd: FormData) => Promise<H>) {
  const [hasil, kirim, sedangAksi] = useActionState(aksi, null);
  const [sedangTransisi, mulai] = useTransition();
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const pengirim = (e.nativeEvent as SubmitEvent).submitter;
    const fd = new FormData(e.currentTarget, pengirim instanceof HTMLButtonElement ? pengirim : null);
    mulai(() => kirim(fd));
  };
  return { hasil, sedang: sedangAksi || sedangTransisi, onSubmit };
}

/** Pesan hasil di bawah formulir (role alert untuk galat, status untuk berhasil). */
export function PesanHasil({ hasil }: { hasil: { status: "berhasil" | "galat"; pesan: string } | null }) {
  if (!hasil) return null;
  const galat = hasil.status === "galat";
  return (
    <p
      role={galat ? "alert" : "status"}
      className={cn("rounded-[12px] px-4 py-3 text-[0.9375rem] font-semibold", galat ? "bg-bahaya-latar text-bahaya-tua" : "bg-sukses-latar text-sukses-tua")}
    >
      {hasil.pesan}
    </p>
  );
}

/** Saklar hidup/mati (B6). Input checkbox asli ber-role switch; nilai terkirim "ya" bila hidup. */
export function Saklar({ name, label, defaultChecked, petunjuk }: { name: string; label: ReactNode; defaultChecked?: boolean; petunjuk?: ReactNode }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="flex min-h-11 cursor-pointer items-center justify-between gap-4 text-[1.0625rem] text-tinta">
        <span>{label}</span>
        <span className="relative inline-flex shrink-0">
          <input id={id} type="checkbox" role="switch" name={name} value="ya" defaultChecked={defaultChecked} className="peer sr-only" />
          <span
            aria-hidden="true"
            className="h-[28px] w-[52px] rounded-full bg-tinta/25 transition-colors peer-checked:bg-crimson peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-crimson"
          />
          <span
            aria-hidden="true"
            className="absolute top-[3px] left-[3px] size-[22px] rounded-full bg-putih shadow-sm transition-transform peer-checked:translate-x-[24px]"
          />
        </span>
      </label>
      {petunjuk && <p className="mt-1 text-[0.8125rem] text-teks-sekunder">{petunjuk}</p>}
    </div>
  );
}

/** Pilihan tunggal berbentuk pil (radio asli, bisa dipilih dengan panah keyboard). */
export function PilihanPil<T extends string>({
  legenda,
  name,
  pilihan,
  defaultValue,
  galat,
}: {
  legenda: string;
  name: string;
  pilihan: ReadonlyArray<{ nilai: T; label: string }>;
  defaultValue: T;
  galat?: string;
}) {
  const id = useId();
  return (
    <fieldset aria-describedby={galat ? `${id}-galat` : undefined}>
      <legend className="text-[0.8125rem] leading-snug font-semibold text-crimson">{legenda}</legend>
      <div className="mt-2.5 flex flex-wrap gap-2">
        {pilihan.map((p) => (
          <label key={p.nilai} className="sentuh cursor-pointer">
            <input type="radio" name={name} value={p.nilai} defaultChecked={p.nilai === defaultValue} className="peer sr-only" />
            <span className="inline-flex min-h-[38px] items-center rounded-full bg-tinta/[0.07] px-4 text-[0.9375rem] font-semibold text-tinta-lembut transition-colors peer-checked:bg-crimson peer-checked:text-putih peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-crimson hover:bg-tinta/[0.12] peer-checked:hover:bg-crimson-tua">
              {p.label}
            </span>
          </label>
        ))}
      </div>
      {galat && (
        <p id={`${id}-galat`} className="mt-1.5 text-[0.8125rem] font-semibold text-bahaya-tua">
          {galat}
        </p>
      )}
    </fieldset>
  );
}

/**
 * Hapus dua langkah: klik pertama menampilkan konfirmasi di tempat, klik kedua mengirim. Formulir terpisah dari
 * formulir ubah, berisi id saja.
 */
export function TombolHapus({
  aksi,
  id,
  label,
  pertanyaan,
}: {
  aksi: (sebelum: HasilForm | null, fd: FormData) => Promise<HasilForm>;
  id: number;
  label: string;
  pertanyaan: string;
}) {
  const [yakin, setYakin] = useState(false);
  const { hasil, sedang, onSubmit } = useFormAksi(aksi);
  return (
    <form onSubmit={onSubmit} className="mt-5 border-t border-tinta/15 pt-4">
      <input type="hidden" name="id" value={id} />
      {!yakin ? (
        <button
          type="button"
          onClick={() => setYakin(true)}
          className="min-h-11 text-[0.9375rem] font-semibold text-bahaya-tua underline decoration-1 underline-offset-4 hover:text-bahaya"
        >
          {label}
        </button>
      ) : (
        <div className="flex flex-col gap-3" role="group" aria-label={label}>
          <p className="text-[0.9375rem] text-tinta">{pertanyaan}</p>
          <div className="flex flex-wrap gap-3">
            <button type="submit" disabled={sedang} className={KELAS_TOMBOL_TOLAK}>
              {sedang ? "Menghapus..." : "Ya, hapus"}
            </button>
            <button type="button" onClick={() => setYakin(false)} className="min-h-[50px] px-4 font-semibold text-teks-sekunder hover:text-tinta">
              Batal
            </button>
          </div>
        </div>
      )}
      {hasil && (
        <div className="mt-3">
          <PesanHasil hasil={hasil} />
        </div>
      )}
    </form>
  );
}

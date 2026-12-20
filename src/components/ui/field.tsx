import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { cn } from "@/lib/cn";
import { IkonCentang, IkonChevronBawah } from "./ikon";

type Dasar = {
  /** Wajib: dipakai sebagai id bawaan (`f-<name>`) dan nama field di formulir. */
  name: string;
  label: ReactNode;
  /** Pesan galat (validasi server/klien). Bila ada, field ditandai aria-invalid. */
  galat?: string;
  /** Teks bantuan di bawah field. */
  petunjuk?: ReactNode;
  className?: string;
};

function ids(name: string, id?: string) {
  const dasar = id ?? `f-${name}`;
  return { id: dasar, galat: `${dasar}-galat`, petunjuk: `${dasar}-petunjuk` };
}

function describedBy(i: ReturnType<typeof ids>, galat?: string, petunjuk?: ReactNode) {
  return [galat && i.galat, petunjuk && i.petunjuk].filter(Boolean).join(" ") || undefined;
}

const kelasLabel = "block text-[0.8125rem] leading-snug font-semibold text-crimson";
const kelasKontrol =
  "block w-full rounded-none border-0 border-b-2 bg-transparent px-0.5 py-2.5 text-[1.125rem] leading-normal text-tinta " +
  "disabled:cursor-not-allowed disabled:opacity-60";

function kelasGaris(galat?: string) {
  return galat ? "border-bahaya" : "border-crimson/80";
}

function Bawah({ i, galat, petunjuk }: { i: ReturnType<typeof ids>; galat?: string; petunjuk?: ReactNode }) {
  return (
    <>
      {petunjuk && (
        <p id={i.petunjuk} className="mt-1.5 text-[0.8125rem] text-teks-sekunder">
          {petunjuk}
        </p>
      )}
      {galat && (
        <p id={i.galat} className="mt-1.5 text-[0.8125rem] leading-snug font-semibold text-bahaya-tua">
          {galat}
        </p>
      )}
    </>
  );
}

function Wajib({ wajib }: { wajib?: boolean }) {
  return wajib ? <span className="sr-only"> (wajib)</span> : null;
}

export function Input({ name, label, galat, petunjuk, className, id, ...props }: Dasar & InputHTMLAttributes<HTMLInputElement>) {
  const i = ids(name, id);
  return (
    <div className={cn("kolom-isian", className)}>
      <label htmlFor={i.id} className={kelasLabel}>
        {label}
        <Wajib wajib={props.required} />
      </label>
      <div className="garis-fokus mt-1" data-galat={galat ? "" : undefined}>
        <input
          id={i.id}
          name={name}
          aria-invalid={galat ? true : undefined}
          aria-describedby={describedBy(i, galat, petunjuk)}
          className={cn(kelasKontrol, kelasGaris(galat))}
          {...props}
        />
      </div>
      <Bawah i={i} galat={galat} petunjuk={petunjuk} />
    </div>
  );
}

export function Textarea({ name, label, galat, petunjuk, className, id, rows = 4, ...props }: Dasar & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const i = ids(name, id);
  return (
    <div className={cn("kolom-isian", className)}>
      <label htmlFor={i.id} className={kelasLabel}>
        {label}
        <Wajib wajib={props.required} />
      </label>
      <div className="garis-fokus mt-1" data-galat={galat ? "" : undefined}>
        <textarea
          id={i.id}
          name={name}
          rows={rows}
          aria-invalid={galat ? true : undefined}
          aria-describedby={describedBy(i, galat, petunjuk)}
          className={cn(kelasKontrol, kelasGaris(galat), "resize-y")}
          {...props}
        />
      </div>
      <Bawah i={i} galat={galat} petunjuk={petunjuk} />
    </div>
  );
}

type Opsi = { nilai: string; label: string };

export function Select({
  name,
  label,
  galat,
  petunjuk,
  className,
  id,
  opsi,
  placeholder,
  ...props
}: Dasar & SelectHTMLAttributes<HTMLSelectElement> & { opsi: Opsi[]; placeholder?: string }) {
  const i = ids(name, id);
  return (
    <div className={cn("kolom-isian", className)}>
      <label htmlFor={i.id} className={kelasLabel}>
        {label}
        <Wajib wajib={props.required} />
      </label>
      <div className="garis-fokus mt-1" data-galat={galat ? "" : undefined}>
        <select
          id={i.id}
          name={name}
          aria-invalid={galat ? true : undefined}
          aria-describedby={describedBy(i, galat, petunjuk)}
          className={cn(kelasKontrol, kelasGaris(galat), "appearance-none pr-9")}
          defaultValue={props.value === undefined && props.defaultValue === undefined && placeholder ? "" : undefined}
          {...props}
        >
          {placeholder && (
            <option value="" disabled>
              {placeholder}
            </option>
          )}
          {opsi.map((o) => (
            <option key={o.nilai} value={o.nilai}>
              {o.label}
            </option>
          ))}
        </select>
        <IkonChevronBawah className="pointer-events-none absolute top-1/2 right-1 -translate-y-1/2 text-crimson" />
      </div>
      <Bawah i={i} galat={galat} petunjuk={petunjuk} />
    </div>
  );
}

type PilihanProps = Omit<Dasar, "petunjuk"> & Omit<InputHTMLAttributes<HTMLInputElement>, "type">;

/** Kotak centang (N8: "Saya sudah membaca dan setuju ..."). */
export function KotakCentang({ name, label, galat, className, id, ...props }: PilihanProps) {
  const i = ids(props.value !== undefined ? `${name}-${String(props.value)}` : name, id);
  return (
    <div className={className}>
      <label htmlFor={i.id} className="sentuh flex cursor-pointer items-start gap-3.5 text-[1.0625rem] leading-snug text-tinta">
        <span className="relative mt-[-3px] inline-flex size-7 shrink-0">
          <input
            id={i.id}
            name={name}
            type="checkbox"
            aria-invalid={galat ? true : undefined}
            aria-describedby={galat ? i.galat : undefined}
            className={cn(
              "peer size-7 cursor-pointer appearance-none rounded-[7px] border-2 bg-putih/50 transition-colors",
              "checked:border-crimson checked:bg-crimson disabled:cursor-not-allowed disabled:opacity-60",
              galat ? "border-bahaya" : "border-crimson",
            )}
            {...props}
          />
          <IkonCentang
            ukuran={16}
            strokeWidth={2.5}
            className="pointer-events-none absolute inset-0 m-auto text-rose-muda opacity-0 peer-checked:opacity-100"
          />
        </span>
        <span>{label}</span>
      </label>
      <Bawah i={i} galat={galat} />
    </div>
  );
}

/** Tombol radio; kelompokkan dengan <GrupPilihan>. */
export function Radio({ name, label, className, id, ...props }: Omit<PilihanProps, "galat">) {
  const i = ids(`${name}-${String(props.value ?? "")}`, id);
  return (
    <label htmlFor={i.id} className={cn("sentuh flex cursor-pointer items-start gap-3.5 text-[1.0625rem] leading-snug text-tinta", className)}>
      <span className="relative mt-[-3px] inline-flex size-7 shrink-0">
        <input
          id={i.id}
          name={name}
          type="radio"
          className="peer size-7 cursor-pointer appearance-none rounded-full border-2 border-crimson bg-putih/50 disabled:cursor-not-allowed disabled:opacity-60"
          {...props}
        />
        <span className="pointer-events-none absolute inset-0 m-auto size-3 rounded-full bg-crimson opacity-0 peer-checked:opacity-100" />
      </span>
      <span>{label}</span>
    </label>
  );
}

/** Fieldset untuk sekelompok radio/kotak centang, dengan legenda dan galat bersama. */
export function GrupPilihan({ legenda, galat, children, className }: { legenda: ReactNode; galat?: string; children: ReactNode; className?: string }) {
  return (
    <fieldset className={className} aria-invalid={galat ? true : undefined}>
      <legend className={kelasLabel}>{legenda}</legend>
      <div className="mt-3 flex flex-col gap-3">{children}</div>
      {galat && <p className="mt-1.5 text-[0.8125rem] font-semibold text-bahaya-tua">{galat}</p>}
    </fieldset>
  );
}

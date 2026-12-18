"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useId, useState, useTransition, type FormEvent } from "react";
import { Input } from "@/components/ui/field";
import { Tombol } from "@/components/ui/tombol";
import { masukAdmin } from "../../actions";
import { LogoKartu } from "../bagian";

/** A1: kartu masuk admin. */
export function FormMasukAdmin() {
  const params = useSearchParams();
  const [tampil, setTampil] = useState(false);
  const [pesan, setPesan] = useState<string | undefined>();
  const [galat, setGalat] = useState<{ email?: string; sandi?: string }>({});
  const [mengirim, mulai] = useTransition();
  const idPesan = useId();

  function kirim(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    fd.set("ke", params.get("ke") ?? "/admin");
    setPesan(undefined);
    mulai(async () => {
      const h = await masukAdmin(fd);
      if (h?.status === "galat") {
        setPesan(h.pesan);
        setGalat(h.galat ?? {});
      }
    });
  }

  return (
    <div className="relative rounded-[18px] rounded-tl-[48px] rounded-br-[48px] bg-rose-muda text-tinta shadow-keping lg:w-[470px]">
      <form onSubmit={kirim} noValidate className="px-6 pt-10 pb-10 sm:px-10">
        <LogoKartu />
        <p className="eyebrow mt-8 text-tinta">Khusus pengurus</p>
        <h2 className="mt-1 text-[2.25rem] leading-tight font-semibold tracking-[-0.02em] sm:text-[2.5rem]">Masuk ke admin</h2>
        <Input
          name="email"
          type="email"
          label="Email"
          autoComplete="username"
          inputMode="email"
          placeholder="nama@inapr.org"
          required
          galat={galat.email}
          className="mt-6"
        />
        <div className="relative mt-6">
          <Input
            name="sandi"
            type={tampil ? "text" : "password"}
            label="Kata sandi"
            autoComplete="current-password"
            required
            galat={galat.sandi}
            className="[&_input]:pr-24"
          />
          <button
            type="button"
            onClick={() => setTampil((v) => !v)}
            aria-pressed={tampil}
            className="absolute top-[26px] right-0.5 flex h-11 items-center px-1 text-[0.9375rem] font-semibold text-crimson hover:text-crimson-tua"
          >
            {tampil ? "Sembunyikan" : "Tampilkan"}
          </button>
        </div>
        {pesan && (
          <p id={idPesan} role="alert" className="mt-6 rounded-[14px] bg-bahaya-latar px-4 py-3 text-[0.9375rem] leading-relaxed font-medium text-bahaya-tua">
            {pesan}
          </p>
        )}
        <Tombol type="submit" lebarPenuh className="mt-6" disabled={mengirim}>
          {mengirim ? "Memeriksa…" : "Masuk"}
        </Tombol>
        <p className="mt-6 text-center">
          <Link href="/admin/lupa-kata-sandi" className="text-[1.0625rem] font-semibold text-crimson hover:text-crimson-tua hover:underline">
            Lupa kata sandi?
          </Link>
        </p>
      </form>
    </div>
  );
}

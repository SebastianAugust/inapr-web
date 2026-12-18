"use client";

import Link from "next/link";
import { useState, useTransition, type FormEvent } from "react";
import { PuzzleStack, type DataKeping } from "@/components/puzzle";
import { Input } from "@/components/ui/field";
import { Tombol } from "@/components/ui/tombol";
import { RESET_BERLAKU_MENIT, SANDI_MIN } from "@/lib/auth/aturan";
import { mintaResetSandi, simpanSandiBaru } from "../../actions";
import { LogoKartu } from "../bagian";

const KELAS_ISI = "px-6 pt-8 pb-9 sm:px-[38px] sm:pt-[34px] sm:pb-[34px]";
const KELAS_TAUTAN = "text-[1.0625rem] font-semibold text-crimson hover:text-crimson-tua hover:underline";

/** A5 keping 1 (email) dan keping 2 (cek emailmu). */
export function FormLupa({ tautanGagal }: { tautanGagal: boolean }) {
  const [galatEmail, setGalatEmail] = useState<string | undefined>();
  const [pesan, setPesan] = useState<string | undefined>(
    tautanGagal ? "Tautan atur ulang sudah tidak berlaku atau sudah dipakai. Minta tautan baru di bawah." : undefined,
  );
  const [terkirim, setTerkirim] = useState(false);
  const [mengirim, mulai] = useTransition();

  function kirim(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    setPesan(undefined);
    setGalatEmail(undefined);
    mulai(async () => {
      const h = await mintaResetSandi(fd);
      if (h.status === "galat") {
        setGalatEmail(h.galatEmail);
        if (!h.galatEmail) setPesan(h.pesan);
        return;
      }
      setTerkirim(true);
    });
  }

  const keping: DataKeping[] = [
    {
      kunci: "email",
      "aria-label": "Atur ulang kata sandi",
      kelasIsi: KELAS_ISI,
      isi: (
        <form onSubmit={kirim} noValidate>
          <LogoKartu />
          <p className="eyebrow mt-8 text-tinta">Khusus pengurus</p>
          <h2 className="mt-1 text-[2.25rem] leading-tight font-semibold tracking-[-0.02em]">Atur ulang kata sandi</h2>
          <p className="mt-2 text-[1rem] leading-relaxed text-tinta">Masukkan email adminmu. Kami kirim tautan untuk membuat kata sandi baru.</p>
          <Input name="email" type="email" label="Email" autoComplete="username" inputMode="email" placeholder="nama@inapr.org" required galat={galatEmail} className="mt-6" />
          {pesan && (
            <p role="alert" className="mt-5 rounded-[14px] bg-bahaya-latar px-4 py-3 text-[0.9375rem] leading-relaxed font-medium text-bahaya-tua">
              {pesan}
            </p>
          )}
          <Tombol type="submit" className="mt-7" disabled={mengirim}>
            {mengirim ? "Mengirim…" : "Kirim tautan"}
          </Tombol>
          <p className="mt-6">
            <Link href="/admin/masuk" className={KELAS_TAUTAN}>
              Kembali ke halaman masuk
            </Link>
          </p>
        </form>
      ),
    },
  ];
  if (terkirim) {
    keping.push({
      kunci: "cek",
      "aria-label": "Cek emailmu",
      kelasIsi: KELAS_ISI,
      isi: (
        <div role="status">
          <p className="eyebrow text-sukses-tua">Setelah dikirim</p>
          <h2 className="mt-1 text-[1.75rem] leading-tight font-semibold tracking-[-0.01em]">Cek emailmu</h2>
          <p className="mt-3 text-[1.0625rem] leading-relaxed">
            Jika email itu terdaftar sebagai pengurus, tautan atur ulang sudah dikirim. Berlaku {RESET_BERLAKU_MENIT} menit.
          </p>
        </div>
      ),
    });
  }
  return <PuzzleStack keping={keping} className="text-tinta lg:w-[520px]" />;
}

/** A5 keping 3: buat kata sandi baru dari tautan di email. */
export function FormSandiBaru({ token }: { token: string }) {
  const [galat, setGalat] = useState<{ sandi?: string; ulangi?: string }>({});
  const [pesan, setPesan] = useState<string | undefined>();
  const [tersimpan, setTersimpan] = useState(false);
  const [mengirim, mulai] = useTransition();

  function kirim(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    fd.set("token", token);
    setPesan(undefined);
    mulai(async () => {
      const h = await simpanSandiBaru(fd);
      if (h.status === "galat") {
        setPesan(h.galat ? undefined : h.pesan);
        setGalat(h.galat ?? {});
        return;
      }
      setTersimpan(true);
    });
  }

  const keping: DataKeping = {
    kunci: "sandi",
    "aria-label": "Buat kata sandi baru",
    kelasIsi: KELAS_ISI,
    sudut: "kanan-bawah",
    isi: tersimpan ? (
      <div role="status">
        <LogoKartu />
        <p className="eyebrow mt-8 text-sukses-tua">Kata sandi tersimpan</p>
        <h2 className="mt-1 text-[2rem] leading-tight font-semibold tracking-[-0.01em]">Silakan masuk lagi</h2>
        <p className="mt-3 text-[1.0625rem] leading-relaxed">Kata sandi baru sudah aktif. Semua sesi lama sudah dikeluarkan.</p>
        <p className="mt-6">
          <Link href="/admin/masuk" className={KELAS_TAUTAN}>
            Ke halaman masuk
          </Link>
        </p>
      </div>
    ) : (
      <form onSubmit={kirim} noValidate>
        <LogoKartu />
        <p className="eyebrow mt-8 text-crimson">Dari tautan di email</p>
        <h2 className="mt-1 text-[2rem] leading-tight font-semibold tracking-[-0.01em]">Buat kata sandi baru</h2>
        <Input
          name="sandi"
          type="password"
          label="Kata sandi baru"
          autoComplete="new-password"
          placeholder={`Minimal ${SANDI_MIN} karakter`}
          minLength={SANDI_MIN}
          required
          galat={galat.sandi}
          className="mt-5"
        />
        <Input name="ulangi" type="password" label="Ulangi kata sandi" autoComplete="new-password" required galat={galat.ulangi} className="mt-6" />
        {pesan && (
          <p role="alert" className="mt-5 rounded-[14px] bg-bahaya-latar px-4 py-3 text-[0.9375rem] leading-relaxed font-medium text-bahaya-tua">
            {pesan}{" "}
            <Link href="/admin/lupa-kata-sandi" className="underline">
              Minta tautan baru
            </Link>
          </p>
        )}
        <Tombol type="submit" className="mt-7" disabled={mengirim}>
          {mengirim ? "Menyimpan…" : "Simpan kata sandi"}
        </Tombol>
      </form>
    ),
  };
  return <PuzzleStack keping={[keping]} className="text-tinta lg:w-[520px]" />;
}

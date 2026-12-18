"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useId, useRef, useState, useTransition, type FormEvent } from "react";
import { PuzzleStack, type DataKeping } from "@/components/puzzle";
import { Input } from "@/components/ui/field";
import { KotakKode } from "@/components/ui/kotak-kode";
import { Tombol } from "@/components/ui/tombol";
import { KODE_BERLAKU_MENIT, skemaEmailMasuk } from "@/lib/auth/aturan";
import { masukDenganKode, mintaKodeMasuk } from "./actions";

const PESAN_TAUTAN = "Tautan masuk sudah tidak berlaku atau sudah dipakai. Minta tautan dan kode baru di bawah.";

/** H1: keping "Masuk" (email) lalu keping "Cek emailmu" (kode 6 digit). */
export function FormMasuk() {
  const params = useSearchParams();
  const tautanGagal = params.get("tautan") === "tidak-berlaku";

  const [email, setEmail] = useState("");
  const [galatEmail, setGalatEmail] = useState<string | undefined>();
  const [pesanMinta, setPesanMinta] = useState<string | undefined>();
  const [terkirimKe, setTerkirimKe] = useState<string | null>(null);
  const [kode, setKode] = useState("");
  const [galatKode, setGalatKode] = useState<string | undefined>();
  const [kirimUlang, setKirimUlang] = useState(false);
  const [infoUlang, setInfoUlang] = useState<string | undefined>();
  const [meminta, mulaiMinta] = useTransition();
  const [memeriksa, mulaiPeriksa] = useTransition();
  const judulCek = useRef<HTMLHeadingElement>(null);
  const [fokusCek, setFokusCek] = useState(0);

  const idEyebrow = useId();
  const idLabelKode = useId();
  const idGalatKode = useId();

  useEffect(() => {
    if (fokusCek > 0) judulCek.current?.focus();
  }, [fokusCek]);

  function minta(ulang: boolean) {
    const cek = skemaEmailMasuk.safeParse(email);
    if (!cek.success) {
      setGalatEmail(cek.error.issues[0]?.message);
      return;
    }
    setGalatEmail(undefined);
    setPesanMinta(undefined);
    const fd = new FormData();
    fd.set("email", cek.data);
    mulaiMinta(async () => {
      const h = await mintaKodeMasuk(fd);
      if (h.status === "galat") {
        if (ulang && terkirimKe) setGalatKode(h.pesan);
        else {
          setGalatEmail(h.galatEmail);
          setPesanMinta(h.galatEmail ? undefined : h.pesan);
        }
        return;
      }
      setTerkirimKe(h.email);
      setKode("");
      setGalatKode(undefined);
      setKirimUlang(false);
      setInfoUlang(ulang ? "Kode baru sudah dikirim. Kode sebelumnya tidak berlaku lagi." : undefined);
      if (!ulang) setFokusCek((n) => n + 1);
    });
  }

  function kirimEmail(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    minta(false);
  }

  function periksa(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const bersih = kode.replace(/\s/g, "");
    if (!/^\d{6}$/.test(bersih)) {
      setGalatKode("Ketik 6 digit kode dari email.");
      return;
    }
    setInfoUlang(undefined);
    const fd = new FormData();
    fd.set("kode", bersih);
    mulaiPeriksa(async () => {
      const h = await masukDenganKode(fd);
      // Berhasil = dialihkan ke /akun oleh server; sampai di sini berarti galat.
      if (h?.status === "galat") {
        setGalatKode(h.pesan);
        setKirimUlang(h.kirimUlang);
      }
    });
  }

  const kepingMasuk: DataKeping = {
    kunci: "masuk",
    "aria-label": "Masuk",
    kelasIsi: "px-6 pt-8 pb-8 sm:px-[38px] sm:pt-[38px] sm:pb-[30px]",
    isi: (
      <form onSubmit={kirimEmail} noValidate aria-labelledby={idEyebrow}>
        <p id={idEyebrow} className="eyebrow text-crimson">
          Masuk
        </p>
        <h2 className="mt-1 text-[1.75rem] leading-tight font-semibold tracking-[-0.01em] text-tinta sm:text-[2rem]">Masuk ke halaman anggota</h2>
        <Input
          name="email"
          type="email"
          label="Email"
          autoComplete="email"
          inputMode="email"
          placeholder="nama@institusi.ac.id"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          galat={galatEmail ?? (tautanGagal && !terkirimKe ? PESAN_TAUTAN : undefined)}
          petunjuk="Pakai email yang kamu daftarkan. Tanpa kata sandi: kami kirim tautan dan kode 6 digit."
          className="mt-5"
        />
        {pesanMinta && (
          <p role="alert" className="mt-3 text-[0.9375rem] font-semibold text-bahaya-tua">
            {pesanMinta}
          </p>
        )}
        <Tombol type="submit" className="mt-7 max-sm:w-full" disabled={meminta}>
          {meminta && !terkirimKe ? "Mengirim…" : "Kirim tautan dan kode"}
        </Tombol>
      </form>
    ),
  };

  const kepingCek: DataKeping = {
    kunci: "cek",
    "aria-label": "Cek emailmu",
    kelasIsi: "px-6 pt-8 pb-8 sm:px-[38px] sm:pt-[40px] sm:pb-[38px]",
    isi: (
      <form onSubmit={periksa} noValidate>
        <p className="eyebrow text-sukses-tua">Setelah dikirim</p>
        <h2 ref={judulCek} tabIndex={-1} className="mt-1 text-[1.75rem] leading-tight font-semibold tracking-[-0.01em] text-tinta outline-none">
          Cek emailmu
        </h2>
        <p className="mt-4 text-[1.0625rem] leading-relaxed text-tinta" aria-live="polite">
          Kami kirim tautan dan kode ke <strong className="font-semibold break-all">{terkirimKe}</strong>. Klik tautannya, atau ketik kodenya di
          bawah. Berlaku {KODE_BERLAKU_MENIT} menit dan hanya bisa dipakai sekali.
        </p>
        <p id={idLabelKode} className="mt-5 text-[0.8125rem] font-semibold text-crimson">
          Kode 6 digit
        </p>
        <div className="mt-2.5">
          <KotakKode
            nilai={kode}
            onUbah={(v) => {
              setKode(v);
              if (galatKode && !kirimUlang) setGalatKode(undefined);
            }}
            galat={Boolean(galatKode)}
            describedBy={galatKode ? idGalatKode : undefined}
            idLabel={idLabelKode}
            disabled={memeriksa}
          />
        </div>
        {galatKode && (
          <p id={idGalatKode} role="alert" className="mt-3 text-[0.9375rem] leading-snug font-semibold text-bahaya-tua">
            {galatKode}
          </p>
        )}
        {infoUlang && !galatKode && (
          <p role="status" className="mt-3 text-[0.9375rem] text-sukses-tua">
            {infoUlang}
          </p>
        )}
        {kirimUlang ? (
          <Tombol varian="outline" className="mt-5" onClick={() => minta(true)} disabled={meminta}>
            {meminta ? "Mengirim…" : "Kirim kode baru"}
          </Tombol>
        ) : (
          <Tombol type="submit" className="mt-5" disabled={memeriksa}>
            {memeriksa ? "Memeriksa…" : "Masuk"}
          </Tombol>
        )}
        <p className="mt-5 text-[0.9375rem] text-tinta">
          Tidak ada email? Periksa folder spam, atau{" "}
          <button
            type="button"
            onClick={() => minta(true)}
            disabled={meminta}
            className="font-semibold text-crimson underline decoration-2 underline-offset-4 hover:text-crimson-tua disabled:opacity-60"
          >
            kirim ulang
          </button>
          .
        </p>
      </form>
    ),
  };

  return (
    <PuzzleStack
      keping={terkirimKe ? [kepingMasuk, kepingCek] : [kepingMasuk]}
      posisiTonjolan="tengah"
      className="max-w-[620px]"
    />
  );
}

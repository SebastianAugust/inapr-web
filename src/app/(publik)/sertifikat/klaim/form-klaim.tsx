"use client";

import { useActionState, type ReactNode } from "react";
import { JudulKeping } from "@/components/publik";
import { PuzzlePiece } from "@/components/puzzle";
import { KartuHasil, PratinjauSertifikat } from "@/components/sertifikat";
import { Input, Select } from "@/components/ui/field";
import { Tombol, TombolTautan } from "@/components/ui/tombol";
import { KONTAK } from "@/lib/navigasi";
import { klaimAksi } from "./actions";
import type { HasilKlaimForm } from "./jenis";

const AWAL: HasilKlaimForm = { status: "awal" };

const PARAGRAF = "mt-3 text-[1.0625rem] leading-relaxed text-tinta-lembut";

/** Kartu hasil di bawah formulir (N6 A, B, C) sesuai jawaban server. */
function Hasil({ state }: { state: HasilKlaimForm }) {
  switch (state.status) {
    case "terbit":
      return (
        <KartuHasil nada="sukses" eyebrow="Anggota dan hadir" judul="Sertifikatmu siap.">
          <PratinjauSertifikat {...state.pratinjau} tanggal={new Date(state.pratinjau.tanggal)} className="mt-5 max-w-[340px]" />
          <p className={PARAGRAF}>
            Kode verifikasi <span className="font-mono font-semibold text-tinta">{state.pratinjau.kode}</span>. Salinan PDF juga dikirim ke emailmu.
          </p>
          {/* Unduhan biasa (bukan navigasi klien): rute mengembalikan PDF. */}
          <a href={state.tautan} download className="mt-5 inline-flex min-h-14 items-center rounded-full bg-tinta px-[30px] text-[1.0625rem] font-semibold text-rose-muda gerak-tombol hover:bg-crimson-tua">
            Unduh PDF
          </a>
          <p className="mt-2 text-[0.875rem] text-teks-sekunder">Tautan unduh berlaku satu jam. Setelah itu, unduh dari halaman anggota.</p>
        </KartuHasil>
      );
    case "sudah-terbit":
      return (
        <KartuHasil nada="sukses" eyebrow="Sertifikat sudah terbit" judul="Sertifikatmu sudah terbit sebelumnya.">
          <p className={PARAGRAF}>
            Sertifikat untuk email ini dan webinar ini sudah diterbitkan. Kami kirim ulang PDF-nya ke email yang kamu isi. Kamu juga bisa
            mengunduhnya dari halaman anggota.
          </p>
          <TombolTautan href="/masuk" className="mt-5">
            Masuk ke halaman anggota
          </TombolTautan>
        </KartuHasil>
      );
    case "belum-hadir":
      return (
        <KartuHasil nada="peringatan" eyebrow="Anggota, kehadiran belum tercatat" judul="Kehadiranmu belum tercatat.">
          <p className={PARAGRAF}>
            Absensi diperiksa pengurus setelah webinar. Kalau kamu merasa hadir, hubungi {KONTAK.email} dengan menyebut nomor anggotamu.
          </p>
          <TombolTautan href="/kontak" varian="outline" className="mt-5">
            Hubungi pengurus
          </TombolTautan>
        </KartuHasil>
      );
    case "kedaluwarsa":
      return (
        <KartuHasil nada="rose" eyebrow="Keanggotaan berakhir" judul="Keanggotaanmu sudah berakhir.">
          <p className={PARAGRAF}>
            Sertifikat hanya untuk anggota INAPR yang aktif dan hadir. Perpanjang keanggotaan dari halaman anggota, lalu klaim lagi.
          </p>
          <TombolTautan href="/masuk" className="mt-5">
            Masuk untuk perpanjang
          </TombolTautan>
        </KartuHasil>
      );
    case "bukan-anggota":
      return (
        <KartuHasil nada="rose" eyebrow="Bukan anggota" judul="Sertifikat khusus anggota.">
          <p className={PARAGRAF}>
            Webinar ini terbuka untuk umum, tetapi sertifikat hanya untuk anggota INAPR yang hadir. Kamu bisa daftar jadi anggota untuk webinar
            berikutnya.
          </p>
          <TombolTautan href="/daftar" className="mt-5">
            Daftar jadi anggota
          </TombolTautan>
        </KartuHasil>
      );
    default:
      return null;
  }
}

/** Klaim sertifikat (N6): formulir + satu kartu hasil yang tersambung di bawahnya. */
export function FormKlaim({ opsi }: { opsi: Array<{ nilai: string; label: string }> }) {
  const [state, aksi, menunggu] = useActionState(klaimAksi, AWAL);
  const nilai = state.status === "awal" ? { email: "", kegiatan: "" } : state.nilai;
  const galat = state.status === "galat" ? (state.galat ?? {}) : {};

  const form: ReactNode = (
    <form action={aksi} noValidate>
      <JudulKeping eyebrow="Klaim" judul="Cari sertifikatmu" />
      <div className="mt-6 grid gap-x-6 gap-y-5 sm:grid-cols-2">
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
          key={`email-${nilai.email}`}
        />
        {opsi.length > 0 ? (
          <Select
            name="kegiatan"
            label="Webinar"
            required
            opsi={opsi}
            placeholder="Pilih webinar"
            defaultValue={nilai.kegiatan || ""}
            galat={galat.kegiatan}
            key={`kegiatan-${nilai.kegiatan}`}
          />
        ) : (
          <p className="self-end text-[1rem] text-tinta-lembut">Belum ada webinar yang menerbitkan sertifikat.</p>
        )}
      </div>
      <Tombol type="submit" className="mt-7" disabled={menunggu || opsi.length === 0}>
        {menunggu ? "Memeriksa…" : "Cek sertifikat"}
      </Tombol>
      <p role="status" aria-live="polite" className="mt-3 min-h-5 text-[0.875rem] font-semibold text-bahaya-tua">
        {state.status === "galat" ? state.pesan : ""}
      </p>
    </form>
  );

  const adaHasil = state.status !== "awal" && state.status !== "galat";
  return (
    <div className="mt-8 max-w-[780px]">
      <PuzzlePiece warna={1} tonjolan={adaHasil ? "kiri" : undefined} kelasIsi="lg:px-[38px]! lg:py-[32px]!">
        {form}
      </PuzzlePiece>
      {adaHasil && (
        <div className="mt-[60px] max-w-[600px]">
          <Hasil state={state} />
        </div>
      )}
    </div>
  );
}

"use client";

import Link from "next/link";
import { useActionState, useState, type ReactNode } from "react";
import { JudulKeping, KELAS_TAUTAN_GARIS } from "@/components/publik";
import { PuzzlePiece, PuzzleStack } from "@/components/puzzle";
import { Input } from "@/components/ui/field";
import { Tombol } from "@/components/ui/tombol";
import { KONTAK } from "@/lib/navigasi";
import { daftarWebinarAksi } from "./actions";
import { HONEYPOT_WEBINAR, type HasilDaftarWebinarForm } from "./jenis";

const AWAL: HasilDaftarWebinarForm = { status: "awal" };

const kelasChip =
  "inline-flex min-h-12 items-center rounded-full border-2 border-crimson px-5 text-[1rem] font-semibold text-tinta transition-colors " +
  "peer-checked:bg-crimson peer-checked:text-putih hover:bg-crimson/[0.07] peer-checked:hover:bg-crimson " +
  "peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-tinta";

function TautanGrup() {
  return /^https?:\/\//.test(KONTAK.grupTelegram) ? (
    <a href={KONTAK.grupTelegram} target="_blank" rel="noreferrer" className={`${KELAS_TAUTAN_GARIS} text-crimson`}>
      Gabung grup Telegram INAPR
    </a>
  ) : (
    <span className="font-semibold text-tinta">{KONTAK.grupTelegram}</span>
  );
}

/** Kartu kanan N4: email cocok dengan anggota (hijau). */
function KartuAnggota({ sapaan }: { sapaan?: string }) {
  return (
    <PuzzlePiece warna="var(--color-sukses-latar)" sudut="kanan-bawah" kelasIsi="lg:px-[30px]! lg:py-[28px]!">
      <p className="eyebrow text-[0.75rem] text-sukses-tua">Email cocok dengan anggota</p>
      <p className="mt-2 text-[1.375rem] leading-tight font-semibold text-tinta">{sapaan ? `Halo, ${sapaan}.` : "Kamu dikenali sebagai anggota."}</p>
      {sapaan && <p className="mt-2 font-mono text-[0.9375rem] text-tinta-lembut">Nomor anggota dan masa berlakumu tercantum di email konfirmasi.</p>}
      <p className="mt-3 text-[1rem] leading-relaxed text-tinta-lembut">Sertifikat bisa kamu klaim setelah kehadiranmu tercatat.</p>
    </PuzzlePiece>
  );
}

/** Kartu kanan N4: email belum terdaftar sebagai anggota (kuning). */
function KartuUmum() {
  return (
    <PuzzlePiece warna="var(--color-peringatan-latar)" sudut="kanan-bawah" kelasIsi="lg:px-[30px]! lg:py-[28px]!">
      <p className="eyebrow text-[0.75rem] text-peringatan-teks">Email belum terdaftar sebagai anggota</p>
      <p className="mt-2 text-[1rem] leading-relaxed text-tinta">Kamu tetap bisa ikut webinar. Sertifikat hanya untuk anggota INAPR yang hadir.</p>
      <Link href="/daftar" className={`${KELAS_TAUTAN_GARIS} mt-3 text-[1.0625rem] text-crimson`}>
        Daftar jadi anggota
      </Link>
    </PuzzlePiece>
  );
}

/**
 * Formulir daftar webinar (N4) beserta kolom kanan "Dua kemungkinan yang muncul". Sebelum dikirim kolom kanan
 * menjelaskan kedua kemungkinan; setelah terdaftar hanya kartu yang berlaku yang tampil. Pencocokan email dengan
 * anggota dilakukan di server saat formulir dikirim (bukan saat mengetik) supaya formulir publik tidak bisa dipakai
 * memeriksa siapa saja yang anggota.
 */
export function FormDaftarWebinar({ slug, kepala, jadwal, terbuka, pesanTutup }: { slug: string; kepala: ReactNode; jadwal: string; terbuka: boolean; pesanTutup?: string }) {
  const [state, aksi, menunggu] = useActionState(daftarWebinarAksi.bind(null, slug), AWAL);
  const [telegram, setTelegram] = useState<"" | "sudah" | "belum">("");
  const galat = state.status === "galat" ? (state.galat ?? {}) : {};
  const nilai = state.status === "galat" ? state.nilai : {};
  const pilihTelegram = telegram || (nilai.telegram === "sudah" || nilai.telegram === "belum" ? nilai.telegram : "");

  let isiForm: ReactNode;
  if (state.status === "terdaftar") {
    isiForm = (
      <div role="status" aria-live="polite">
        <JudulKeping eyebrow="Pendaftaran diterima" judul="Kamu terdaftar." />
        <p className="mt-3 text-[1.0625rem] leading-relaxed text-tinta-lembut">
          Konfirmasi dan tautan webinar dikirim ke <strong className="font-semibold text-tinta">{state.email}</strong>. Periksa juga folder spam.
        </p>
        {state.belumTelegram && (
          <p className="mt-3 text-[1rem] leading-relaxed text-tinta-lembut">
            Informasi terbaru dibagikan di grup Telegram INAPR: <TautanGrup />
          </p>
        )}
      </div>
    );
  } else if (!terbuka) {
    isiForm = (
      <>
        <JudulKeping eyebrow="Data peserta" judul="Pendaftaran tidak dibuka" />
        <p className="mt-3 text-[1.0625rem] text-tinta-lembut">{pesanTutup}</p>
        <Link href={`/kegiatan/${slug}`} className={`${KELAS_TAUTAN_GARIS} mt-4 text-crimson`}>
          Kembali ke detail kegiatan
        </Link>
      </>
    );
  } else {
    isiForm = (
      <form action={aksi} noValidate>
        <JudulKeping eyebrow="Data peserta" judul="Isi data kamu" />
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
          />
          <Input name="nama" label="Nama lengkap" autoComplete="name" required maxLength={150} defaultValue={nilai.nama} galat={galat.nama} />
          <Input
            name="institusi"
            label="Asal institusi"
            autoComplete="organization"
            required
            maxLength={200}
            defaultValue={nilai.institusi}
            galat={galat.institusi}
          />
          <Input
            name="telepon"
            type="tel"
            inputMode="tel"
            label="No. HP"
            autoComplete="tel"
            placeholder="08xx-xxxx-xxxx"
            required
            maxLength={20}
            defaultValue={nilai.telepon}
            galat={galat.telepon}
          />
        </div>

        <div className="mt-6">
          <p id="label-jadwal" className="text-[0.8125rem] font-semibold text-crimson">
            Jadwal
          </p>
          <p aria-labelledby="label-jadwal" className="mt-2.5">
            <span className="inline-flex min-h-12 items-center rounded-full bg-crimson px-5 text-[1rem] font-semibold text-putih">{jadwal}</span>
          </p>
        </div>

        <fieldset className="mt-6" aria-invalid={galat.telegram ? true : undefined} aria-describedby="petunjuk-telegram">
          <legend className="text-[0.8125rem] font-semibold text-crimson">
            Sudah bergabung di grup Telegram INAPR?<span className="sr-only"> (wajib)</span>
          </legend>
          <div className="mt-2.5 flex flex-wrap gap-2.5">
            {(["sudah", "belum"] as const).map((v) => (
              <label key={v} className="cursor-pointer">
                <input
                  type="radio"
                  name="telegram"
                  value={v}
                  checked={pilihTelegram === v}
                  onChange={() => setTelegram(v)}
                  className="peer sr-only"
                />
                <span className={kelasChip}>{v === "sudah" ? "Sudah" : "Belum"}</span>
              </label>
            ))}
          </div>
          {galat.telegram && <p className="mt-1.5 text-[0.8125rem] font-semibold text-bahaya-tua">{galat.telegram}</p>}
          <p id="petunjuk-telegram" className="mt-2 text-[0.875rem] text-teks-sekunder" aria-live="polite">
            {pilihTelegram === "belum" ? (
              <>
                Tautan grup: <TautanGrup />
              </>
            ) : (
              "Pilih \u201CBelum\u201D dan kami tampilkan tautan grupnya."
            )}
          </p>
        </fieldset>

        {/* Honeypot: disembunyikan dari pengguna dan pembaca layar. */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
          <label htmlFor={`f-${HONEYPOT_WEBINAR}`}>Jangan diisi</label>
          <input id={`f-${HONEYPOT_WEBINAR}`} name={HONEYPOT_WEBINAR} type="text" tabIndex={-1} autoComplete="off" />
        </div>

        <Tombol type="submit" className="mt-8" disabled={menunggu}>
          {menunggu ? "Mendaftarkan…" : "Daftar webinar"}
        </Tombol>
        <p role="status" aria-live="polite" className="mt-3 min-h-5 text-[0.875rem] font-semibold text-bahaya-tua">
          {state.status === "galat" ? state.pesan : ""}
        </p>
      </form>
    );
  }

  return (
    <div className="mt-8 grid items-start gap-10 lg:grid-cols-[minmax(0,780px)_400px] lg:gap-[60px]">
      <PuzzleStack
        posisiTonjolan="kiri"
        keping={[
          { kunci: "kepala", isi: kepala, warna: 1, sudut: "kiri-atas", kelasIsi: "lg:px-[38px]! lg:py-[32px]!" },
          { kunci: "form", isi: isiForm, warna: 2, sudut: "kanan-atas", kelasIsi: "lg:px-[38px]! lg:pt-[46px]! lg:pb-[34px]!" },
        ]}
      />
      <section aria-labelledby="judul-kemungkinan" className="flex flex-col gap-7">
        <div>
          <p className="eyebrow text-[0.75rem] text-teks-terang">{state.status === "terdaftar" ? "Pendaftaranmu" : "Setelah email diisi"}</p>
          <h2 id="judul-kemungkinan" className="mt-1.5 text-[1.625rem] leading-[1.2] font-semibold tracking-[-0.01em] text-teks-terang">
            {state.status === "terdaftar" ? (state.anggota ? "Kamu terdaftar sebagai anggota" : "Kamu terdaftar sebagai peserta umum") : "Dua kemungkinan yang muncul"}
          </h2>
        </div>
        {state.status === "terdaftar" ? (
          state.anggota ? (
            <KartuAnggota sapaan={state.sapaan} />
          ) : (
            <KartuUmum />
          )
        ) : (
          <>
            <KartuAnggota />
            <KartuUmum />
          </>
        )}
      </section>
    </div>
  );
}

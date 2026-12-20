"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useMemo, useState, useTransition, type FormEvent, type ReactNode } from "react";
import { PetaPuzzle, SOROTAN_LANGKAH } from "@/components/peta";
import { PuzzleStack, type DataKeping, type SudutBesar } from "@/components/puzzle";
import { KotakCentang, Input, Textarea } from "@/components/ui/field";
import { IkonCentang } from "@/components/ui/ikon";
import { DaftarLangkah, IndikatorLangkah, type StatusLangkah } from "@/components/ui/indikator-langkah";
import { Tombol } from "@/components/ui/tombol";
import { UnggahBerkas } from "@/components/ui/unggah-berkas";
import { cn } from "@/lib/cn";
import { kompresGambar } from "@/lib/kompresi-peramban";
import { DRAF_KOSONG, KUNCI_DRAF, KUNCI_TERKIRIM, langkahBolehDibuka, uraiDraf, type Draf, type Langkah } from "@/lib/pendaftaran/draf";
import {
  ACCEPT,
  AREA_RISET_DAFTAR,
  FIELD_HONEYPOT_DAFTAR,
  galatPerField,
  jenisDariMime,
  periksaBerkas,
  PROFIL_MAKS,
  skemaDataDiri,
  skemaPersetujuan,
  skemaProfil,
  type FieldPendaftaran,
  type GalatPendaftaran, periksaTotalKiriman,
} from "@/lib/pendaftaran/skema";
import { formatRupiah } from "@/lib/publik/format";
import { formatUkuran } from "@/lib/unggah";
import { kirimPendaftaran } from "./actions";

export type PengaturanFormDaftar = {
  biaya: number;
  lamaBerlakuBulan: number;
  batasUnggahByte: number;
  /** Batas total foto + bukti dalam satu kiriman (hosting serverless), null bila tidak dibatasi. */
  batasTotalByte: number | null;
  rekening: { bank: string; nomor: string; pemilik: string };
};

const JUDUL_LANGKAH = ["Data diri", "Profil", "Pembayaran", "Tinjau dan kirim"] as const;
/** Sudut besar per posisi keping (N7, N1, N2, N8); keping 1 yang sudah selesai tanpa sudut besar. */
const SUDUT: Record<Langkah, SudutBesar> = { 1: "kiri-atas", 2: "kanan-atas", 3: "kanan-bawah", 4: "kiri-bawah" };

const kelasChipArea =
  "inline-flex min-h-12 items-center rounded-full border-2 border-crimson px-5 text-[1rem] font-semibold text-tinta transition-colors " +
  "peer-checked:bg-crimson peer-checked:text-putih hover:bg-crimson/[0.07] peer-checked:hover:bg-crimson " +
  "peer-focus-visible:outline-3 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-tinta";

/** Nama tanpa gelar belakang untuk ringkasan (N1: "Anindya Putri · ..."). */
function namaRingkas(nama: string): string {
  return nama.split(",")[0].trim();
}

// ---------------------------------------------------------------------------------------------------------------
// Keping ringkas (langkah selesai / terkunci)
// ---------------------------------------------------------------------------------------------------------------

function KepingSelesai({ judul, isi, onUbah }: { judul: string; isi: string; onUbah: () => void }) {
  return (
    <div className="flex items-center gap-4 text-tinta">
      <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-crimson text-rose-muda">
        <IkonCentang ukuran={16} strokeWidth={2.5} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[1.25rem] leading-tight font-semibold">
          {judul}
          <span className="sr-only"> (selesai)</span>
        </p>
        <p className="mt-1 truncate text-[0.9375rem] text-teks-sekunder">{isi}</p>
      </div>
      <button
        type="button"
        onClick={onUbah}
        className="min-h-11 text-[1.0625rem] font-semibold text-crimson underline decoration-2 underline-offset-[7px]"
      >
        Ubah<span className="sr-only"> {judul.toLowerCase()}</span>
      </button>
    </div>
  );
}

function KepingTerkunci({ nomor, judul, isi }: { nomor: number; judul: string; isi: string }) {
  return (
    <div className="flex items-center gap-4 text-tinta-lembut">
      <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-full border-2 border-crimson text-[1.0625rem] font-semibold text-crimson">
        {nomor}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[1.25rem] leading-tight font-semibold text-tinta">{judul}</p>
        <p className="mt-1 text-[0.9375rem] text-teks-sekunder">{isi}</p>
      </div>
      <span className="text-[0.9375rem] text-teks-sekunder">Terkunci</span>
    </div>
  );
}

function KepalaLangkah({ nomor, judul, deskripsi, idJudul }: { nomor: number; judul: string; deskripsi: ReactNode; idJudul: string }) {
  return (
    <>
      <p className="eyebrow text-crimson">Langkah {nomor} dari 4</p>
      <h2 id={idJudul} tabIndex={-1} className="mt-2 text-judul font-semibold tracking-[-0.01em] text-tinta outline-none">
        {judul}
      </h2>
      <p className="mt-2 text-teks-sekunder">{deskripsi}</p>
    </>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Pilih foto (N1: lingkaran putus-putus)
// ---------------------------------------------------------------------------------------------------------------

function PilihFoto({
  foto,
  batasByte,
  galat,
  onUbah,
}: {
  foto: File | null;
  batasByte: number;
  galat?: string;
  onUbah: (f: File | null, galat?: string) => void;
}) {
  const id = useId();
  const [memproses, setMemproses] = useState(false);
  const pratinjau = useMemo(() => (foto ? URL.createObjectURL(foto) : null), [foto]);
  useEffect(
    () => () => {
      if (pratinjau) URL.revokeObjectURL(pratinjau);
    },
    [pratinjau],
  );

  async function pilih(input: HTMLInputElement) {
    const f = input.files?.[0];
    input.value = "";
    if (!f) return;
    const galatJenis = periksaBerkas({ ukuran: 1, jenis: jenisDariMime(f.type) }, "foto", batasByte);
    if (galatJenis) return onUbah(foto, galatJenis);
    setMemproses(true);
    try {
      const hasil = await kompresGambar(f);
      const g = periksaBerkas({ ukuran: hasil.size, jenis: jenisDariMime(hasil.type) }, "foto", batasByte);
      onUbah(g ? foto : hasil, g ?? undefined);
    } catch {
      onUbah(foto, "Foto gagal diproses. Coba berkas lain.");
    } finally {
      setMemproses(false);
    }
  }

  const idGalat = `${id}-galat`;
  return (
    <div>
      <div className="flex items-center gap-7">
        <label
          htmlFor={id}
          className={cn(
            "relative inline-flex size-[136px] shrink-0 cursor-pointer items-center justify-center overflow-hidden rounded-full border-2 border-dashed bg-rose-muda/70 text-[0.9375rem] font-semibold text-crimson",
            "has-[input:focus-visible]:outline-3 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-tinta",
            galat ? "border-bahaya" : "border-crimson",
          )}
        >
          <input
            id={id}
            type="file"
            accept={ACCEPT.foto}
            className="sr-only"
            disabled={memproses}
            aria-invalid={galat ? true : undefined}
            aria-describedby={cn(`${id}-ket`, galat && idGalat)}
            onChange={(e) => void pilih(e.currentTarget)}
          />
          {pratinjau ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element -- pratinjau lokal (blob:), bukan aset situs */}
              <img src={pratinjau} alt="Pratinjau foto" className="absolute inset-0 size-full object-cover" />
              <span className="absolute inset-x-0 bottom-0 bg-tinta/70 py-1.5 text-center text-[0.8125rem] text-rose-muda">Ganti foto</span>
            </>
          ) : (
            <span>{memproses ? "Memproses…" : "Pilih foto"}</span>
          )}
        </label>
        <div id={`${id}-ket`}>
          <p className="text-[0.8125rem] font-semibold text-crimson">Foto</p>
          <p className="mt-1.5 text-[1.0625rem] font-semibold text-tinta">
            {foto ? `${foto.name} · ${formatUkuran(foto.size)}` : "Unggah 1 berkas gambar"}
          </p>
          <p className="mt-1.5 text-[0.9375rem] text-teks-sekunder">Maksimal {formatUkuran(batasByte)}.</p>
        </div>
      </div>
      {galat && (
        <p id={idGalat} role="alert" className="mt-2 text-[0.8125rem] leading-snug font-semibold text-bahaya-tua">
          {galat}
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------------
// Formulir
// ---------------------------------------------------------------------------------------------------------------

/** Formulir pendaftaran anggota 4 langkah (N7, N1, N2, N8). Draf teks disimpan di sessionStorage, berkas di memori. */
export function FormDaftar({ pengaturan }: { pengaturan: PengaturanFormDaftar }) {
  const router = useRouter();
  const idDasar = useId();
  const [draf, setDraf] = useState<Draf>(DRAF_KOSONG);
  const [dimuat, setDimuat] = useState(false);
  /** True bila draf yang dipulihkan memindahkan pengguna dari langkah 1 (memicu pemudaran halus, bukan penyembunyian). */
  const [dipulihkan, setDipulihkan] = useState(false);
  const [foto, setFoto] = useState<File | null>(null);
  const [bukti, setBukti] = useState<File | null>(null);
  const [galat, setGalat] = useState<GalatPendaftaran>({});
  const [pesan, setPesan] = useState<string | null>(null);
  const [mengirim, mulaiKirim] = useTransition();
  /** Bertambah setiap pengguna pindah langkah; memicu fokus ke judul langkah aktif. */
  const [permintaanFokus, setPermintaanFokus] = useState(0);

  const langkah = draf.langkah;
  const idJudul = (l: number) => `${idDasar}-langkah-${l}`;

  // Muat draf sekali setelah hidrasi (sessionStorage tidak tersedia saat render server).
  useEffect(() => {
    const d = uraiDraf(sessionStorage.getItem(KUNCI_DRAF));
    const langkahPulih = langkahBolehDibuka(d, { foto: false, bukti: false });
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sinkronisasi satu kali dari sessionStorage
    setDraf({ ...d, langkah: langkahPulih });
    setDipulihkan(langkahPulih !== 1);
    setDimuat(true);
  }, []);

  useEffect(() => {
    if (dimuat) sessionStorage.setItem(KUNCI_DRAF, JSON.stringify(draf));
  }, [draf, dimuat]);

  // Setelah pindah langkah karena tindakan pengguna, fokus ke judul langkah aktif.
  useEffect(() => {
    if (permintaanFokus === 0) return;
    const el = document.getElementById(idJudul(langkah));
    el?.focus({ preventScroll: true });
    el?.closest("li")?.scrollIntoView({ behavior: "smooth", block: "start" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- hanya saat diminta; idJudul dan langkah terbaca terkini
  }, [permintaanFokus]);

  function ubah<K extends keyof Draf>(k: K, v: Draf[K]) {
    setDraf((d) => ({ ...d, [k]: v }));
    if (galat[k as FieldPendaftaran]) setGalat((g) => ({ ...g, [k]: undefined }));
  }

  function keLangkah(l: Langkah) {
    setPermintaanFokus((n) => n + 1);
    setPesan(null);
    setDraf((d) => ({ ...d, langkah: l }));
  }

  /** Validasi langkah aktif dengan skema yang sama dengan server; lanjut bila lolos. */
  function lanjut(e: FormEvent) {
    e.preventDefault();
    let g: GalatPendaftaran = {};
    if (langkah === 1) {
      const h = skemaDataDiri.safeParse(draf);
      if (!h.success) g = galatPerField(h.error);
    } else if (langkah === 2) {
      const h = skemaProfil.safeParse(draf);
      if (!h.success) g = galatPerField(h.error);
      const gf = periksaBerkas(foto && { ukuran: foto.size, jenis: jenisDariMime(foto.type) }, "foto", pengaturan.batasUnggahByte);
      if (gf) g.foto = gf;
    } else if (langkah === 3) {
      const gb =
        periksaBerkas(bukti && { ukuran: bukti.size, jenis: jenisDariMime(bukti.type) }, "bukti", pengaturan.batasUnggahByte) ??
        periksaTotalKiriman(foto?.size ?? 0, bukti?.size ?? 0, pengaturan.batasTotalByte);
      if (gb) g.bukti = gb;
    }
    setGalat(g);
    if (Object.values(g).some(Boolean)) {
      setPesan(null);
      // Fokus ke field pertama yang bergalat.
      const pertama = (Object.keys(g) as FieldPendaftaran[]).find((k) => g[k]);
      requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-field="${pertama}"] input, [data-field="${pertama}"] textarea, #f-${pertama}`)?.focus());
      return;
    }
    keLangkah((langkah + 1) as Langkah);
  }

  function kirim(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const persetujuan = skemaPersetujuan.safeParse(draf);
    if (!persetujuan.success) {
      setGalat(galatPerField(persetujuan.error));
      return;
    }
    if (!foto || !bukti) {
      keLangkah(!foto ? 2 : 3);
      return;
    }
    const gTotal = periksaTotalKiriman(foto.size, bukti.size, pengaturan.batasTotalByte);
    if (gTotal) {
      setGalat({ bukti: gTotal });
      keLangkah(3);
      return;
    }
    const fd = new FormData();
    for (const k of ["email", "nama", "institusi", "telepon", "profilSingkat"] as const) fd.set(k, draf[k]);
    for (const a of draf.areaRiset) fd.append("areaRiset", a);
    fd.set("setuju", draf.setuju ? "1" : "0");
    fd.set("tampilDiDirektori", draf.tampilDiDirektori ? "1" : "0");
    fd.set("foto", foto);
    fd.set("bukti", bukti);
    const jebakan = new FormData(e.currentTarget).get(FIELD_HONEYPOT_DAFTAR);
    if (typeof jebakan === "string") fd.set(FIELD_HONEYPOT_DAFTAR, jebakan);

    setPesan(null);
    mulaiKirim(async () => {
      let hasil;
      try {
        hasil = await kirimPendaftaran(fd);
      } catch {
        // Termasuk penolakan platform (mis. body di atas batas hosting) yang tidak sampai ke server action.
        setPesan("Pendaftaran gagal terkirim. Periksa koneksi internet, atau perkecil berkas yang diunggah, lalu coba lagi.");
        return;
      }
      if (hasil.status === "terkirim") {
        sessionStorage.removeItem(KUNCI_DRAF);
        sessionStorage.setItem(KUNCI_TERKIRIM, JSON.stringify({ sapaan: hasil.sapaan, email: hasil.email }));
        router.push("/daftar/terkirim");
        return;
      }
      setGalat(hasil.galat ?? {});
      setPesan(hasil.pesan);
      if (hasil.langkah && hasil.langkah < 4) keLangkah(hasil.langkah);
    });
  }

  const biaya = formatRupiah(pengaturan.biaya);
  const rek = pengaturan.rekening;

  // ------------------------------------------------------------------ isi langkah aktif
  const tombolKembali = (
    <Tombol varian="outline" onClick={() => keLangkah((langkah - 1) as Langkah)}>
      Kembali
    </Tombol>
  );
  const pesanUmum = pesan && (
    <p role="alert" className="mt-6 rounded-[12px] bg-bahaya-latar px-4 py-3 text-[0.9375rem] font-semibold text-bahaya-tua">
      {pesan}
    </p>
  );

  const isiAktif: Record<Langkah, ReactNode> = {
    1: (
      <form method="post" onSubmit={lanjut} noValidate aria-labelledby={idJudul(1)}>
        <KepalaLangkah nomor={1} judul="Data diri" deskripsi="Dipakai untuk kartu anggota dan surat sambutan." idJudul={idJudul(1)} />
        <div className="mt-7 grid gap-x-[26px] gap-y-6 sm:grid-cols-2">
          <Input
            name="email"
            type="email"
            label="Email"
            autoComplete="email"
            placeholder="nama@institusi.ac.id"
            required
            maxLength={254}
            value={draf.email}
            onChange={(e) => ubah("email", e.currentTarget.value)}
            galat={galat.email}
          />
          <Input
            name="nama"
            label="Nama lengkap"
            autoComplete="name"
            placeholder="Sesuai yang ingin tertulis di kartu"
            required
            maxLength={150}
            value={draf.nama}
            onChange={(e) => ubah("nama", e.currentTarget.value)}
            galat={galat.nama}
          />
          <Input
            name="institusi"
            label="Asal institusi"
            autoComplete="organization"
            placeholder="Universitas, lembaga, atau perusahaan"
            required
            maxLength={200}
            value={draf.institusi}
            onChange={(e) => ubah("institusi", e.currentTarget.value)}
            galat={galat.institusi}
          />
          <Input
            name="telepon"
            type="tel"
            inputMode="tel"
            label="No. HP"
            autoComplete="tel"
            placeholder="08xxxxxxxxxx"
            required
            maxLength={20}
            value={draf.telepon}
            onChange={(e) => ubah("telepon", e.currentTarget.value)}
            galat={galat.telepon}
          />
        </div>
        {pesanUmum}
        <Tombol type="submit" className="mt-9 max-sm:w-full">
          Lanjut ke profil
        </Tombol>
      </form>
    ),
    2: (
      <form method="post" onSubmit={lanjut} noValidate aria-labelledby={idJudul(2)}>
        <KepalaLangkah nomor={2} judul="Profil" deskripsi="Foto, area riset, dan profil singkat." idJudul={idJudul(2)} />
        <div className="mt-7" data-field="foto">
          <PilihFoto
            foto={foto}
            batasByte={pengaturan.batasUnggahByte}
            galat={galat.foto}
            onUbah={(f, g) => {
              setFoto(f);
              setGalat((x) => ({ ...x, foto: g }));
            }}
          />
        </div>
        <fieldset className="mt-8" data-field="areaRiset" aria-describedby={`${idDasar}-area-ket`}>
          <legend className="text-[0.8125rem] font-semibold text-crimson">Area riset</legend>
          <div className="mt-2.5 flex flex-wrap gap-2.5">
            {AREA_RISET_DAFTAR.map((a) => (
              <label key={a} className="cursor-pointer">
                <input
                  type="checkbox"
                  className="peer sr-only"
                  checked={draf.areaRiset.includes(a)}
                  aria-invalid={galat.areaRiset ? true : undefined}
                  onChange={(e) =>
                    ubah("areaRiset", e.currentTarget.checked ? [...draf.areaRiset, a] : draf.areaRiset.filter((x) => x !== a))
                  }
                />
                <span className={kelasChipArea}>{a}</span>
              </label>
            ))}
          </div>
          <p id={`${idDasar}-area-ket`} className="mt-2.5 text-[0.9375rem] text-teks-sekunder">
            Boleh pilih lebih dari satu.
          </p>
          {galat.areaRiset && <p className="mt-1.5 text-[0.8125rem] leading-snug font-semibold text-bahaya-tua">{galat.areaRiset}</p>}
        </fieldset>
        <Textarea
          name="profilSingkat"
          label="Profil singkat"
          rows={1}
          maxLength={PROFIL_MAKS}
          value={draf.profilSingkat}
          onChange={(e) => ubah("profilSingkat", e.currentTarget.value)}
          galat={galat.profilSingkat}
          petunjuk={draf.profilSingkat.length > PROFIL_MAKS - 60 ? `${draf.profilSingkat.length}/${PROFIL_MAKS} karakter` : undefined}
          className="mt-8 [&_textarea]:field-sizing-content [&_textarea]:min-h-0 [&_textarea]:resize-none"
        />
        {pesanUmum}
        <div className="mt-9 flex flex-wrap gap-3.5">
          {tombolKembali}
          <Tombol type="submit">Lanjut ke pembayaran</Tombol>
        </div>
      </form>
    ),
    3: (
      <form method="post" onSubmit={lanjut} noValidate aria-labelledby={idJudul(3)}>
        <KepalaLangkah
          nomor={3}
          judul="Pembayaran"
          deskripsi="Biaya keanggotaan [TAHUN] dibayar lewat transfer."
          idJudul={idJudul(3)}
        />
        <p className="mt-7 flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <span className="text-[3.25rem] leading-none font-semibold tracking-[-0.045em] text-tinta sm:text-[4rem]">{biaya}</span>
          <span className="text-[1.0625rem] text-tinta-lembut">
            per tahun · berlaku {pengaturan.lamaBerlakuBulan} bulan sejak disetujui
          </span>
        </p>
        <div className="mt-6 rounded-[18px] bg-rose-muda/80 px-5 py-4 text-[1.0625rem] leading-relaxed text-tinta">
          <p>
            Transfer ke{" "}
            <strong className="font-semibold">
              {rek.bank || "[Nama bank]"} {rek.nomor || "[Nomor rekening]"}
            </strong>
          </p>
          <p>a.n. {rek.pemilik || "[Nama pemilik rekening]"}</p>
        </div>
        <div data-field="bukti">
          <UnggahBerkas
            name="bukti"
            label="Bukti pembayaran"
            accept={ACCEPT.bukti}
            batasByte={pengaturan.batasUnggahByte}
            berkas={bukti}
            prosesBerkas={kompresGambar}
            onBerkasBerubah={(f) => {
              setBukti(f);
              setGalat((g) => ({ ...g, bukti: undefined }));
            }}
            galat={galat.bukti}
            required
            className="mt-8"
          />
        </div>
        {pesanUmum}
        <div className="mt-9 flex flex-wrap gap-3.5">
          {tombolKembali}
          <Tombol type="submit">Tinjau pendaftaran</Tombol>
        </div>
      </form>
    ),
    4: (
      <form method="post" onSubmit={kirim} noValidate aria-labelledby={idJudul(4)}>
        <KepalaLangkah
          nomor={4}
          judul="Tinjau dan kirim"
          deskripsi="Periksa sekali lagi. Setelah dikirim, data tidak bisa kamu ubah sendiri."
          idJudul={idJudul(4)}
        />
        <dl className="mt-6 border-t border-tinta/15">
          {(
            [
              ["Nama", draf.nama, 1, "nama"],
              ["Email", draf.email.trim(), 1, "email"],
              ["Asal institusi", draf.institusi, 1, "institusi"],
              ["No. HP", draf.telepon, 1, "telepon"],
              ["Area riset", draf.areaRiset.join(", "), 2, "areaRiset"],
              ["Profil singkat", draf.profilSingkat.trim() || "Tidak diisi", 2, "profilSingkat"],
              ["Pembayaran", `${biaya} · ${bukti?.name ?? ""}`, 3, "bukti"],
            ] as const
          ).map(([label, nilai, l, field]) => (
            <div
              key={label}
              className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 border-b border-tinta/15 py-3.5 sm:grid-cols-[166px_minmax(0,1fr)_auto]"
            >
              <dt className="col-span-2 text-[0.9375rem] text-teks-sekunder sm:col-span-1">{label}</dt>
              <dd className="font-semibold break-words text-tinta">
                {nilai}
                {galat[field] && <span className="mt-1 block text-[0.8125rem] text-bahaya-tua">{galat[field]}</span>}
              </dd>
              <dd>
                <button
                  type="button"
                  onClick={() => keLangkah(l as Langkah)}
                  className="text-[0.9375rem] font-semibold text-crimson underline decoration-2 underline-offset-[6px]"
                >
                  Ubah<span className="sr-only"> {label.toLowerCase()}</span>
                </button>
              </dd>
            </div>
          ))}
        </dl>
        <div className="mt-5 flex flex-col gap-4">
          <KotakCentang
            name="setuju"
            checked={draf.setuju}
            onChange={(e) => ubah("setuju", e.currentTarget.checked)}
            galat={galat.setuju}
            label={
              <>
                Saya sudah membaca dan setuju dengan{" "}
                <Link href="/privasi" target="_blank" className="underline underline-offset-4">
                  Kebijakan privasi
                </Link>
                . (wajib)
              </>
            }
          />
          <KotakCentang
            name="tampilDiDirektori"
            checked={draf.tampilDiDirektori}
            onChange={(e) => ubah("tampilDiDirektori", e.currentTarget.checked)}
            label="Tampilkan nama dan institusi saya di direktori anggota publik. (opsional)"
          />
        </div>
        {/* Honeypot: tersembunyi dari pengguna dan pembaca layar. */}
        <div aria-hidden="true" className="absolute -left-[9999px] h-px w-px overflow-hidden">
          <label htmlFor={`${idDasar}-${FIELD_HONEYPOT_DAFTAR}`}>Jangan diisi</label>
          <input id={`${idDasar}-${FIELD_HONEYPOT_DAFTAR}`} name={FIELD_HONEYPOT_DAFTAR} type="text" tabIndex={-1} autoComplete="off" />
        </div>
        {pesanUmum}
        <div className="mt-7 flex flex-wrap gap-3.5">
          <Tombol varian="outline" onClick={() => keLangkah(3)} disabled={mengirim}>
            Kembali
          </Tombol>
          <Tombol type="submit" disabled={mengirim}>
            {mengirim ? "Mengirim…" : "Kirim pendaftaran"}
          </Tombol>
        </div>
        <p role="status" className="sr-only">
          {mengirim ? "Mengirim pendaftaran…" : ""}
        </p>
      </form>
    ),
  };

  const ringkasan: Record<1 | 2 | 3, string> = {
    1: [namaRingkas(draf.nama), draf.email.trim().toLowerCase(), draf.institusi.trim()].filter(Boolean).join(" · "),
    2: `${draf.areaRiset.length} area riset${foto ? " · foto terunggah" : ""}`,
    3: bukti ? `${bukti.name} · ${formatUkuran(bukti.size)}` : "",
  };
  const keteranganTerkunci: Record<Langkah, string> = {
    1: "",
    2: "Foto, area riset, dan profil singkat",
    3: `Transfer ${biaya} dan unggah buktinya`,
    4: "Periksa data lalu kirim",
  };

  const keping: DataKeping[] = ([1, 2, 3, 4] as const).map((l) => {
    const status: StatusLangkah = l < langkah ? "selesai" : l === langkah ? "aktif" : "berikutnya";
    return {
      kunci: `langkah-${l}`,
      warna: l,
      sudut: l === 1 && status === "selesai" ? "tidak" : SUDUT[l],
      rapat: status !== "aktif",
      "aria-current": status === "aktif" ? "step" : undefined,
      isi:
        status === "aktif" ? (
          isiAktif[l]
        ) : status === "selesai" ? (
          <KepingSelesai judul={JUDUL_LANGKAH[l - 1]} isi={ringkasan[l as 1 | 2 | 3]} onUbah={() => keLangkah(l)} />
        ) : (
          <KepingTerkunci nomor={l} judul={JUDUL_LANGKAH[l - 1]} isi={keteranganTerkunci[l]} />
        ),
    };
  });

  return (
    <div className="mt-8 grid items-start gap-8 lg:mt-[34px] lg:grid-cols-[400px_minmax(0,780px)] lg:gap-[60px]">
      <div className="text-teks-terang">
        <PetaPuzzle sorotan={SOROTAN_LANGKAH[langkah]} label={`Peta Indonesia, keping ke-${langkah} dari 4`} className="max-w-[400px]" />
        <IndikatorLangkah langkah={langkah} className="mt-6 lg:mt-10" />
        <div className="max-lg:hidden">
          <p className="mt-5 text-[2rem] leading-[1.15] font-semibold tracking-[-0.01em]">
            {langkah === 4 ? (
              <>
                Keping terakhir,
                <br />
                tinggal kirim.
              </>
            ) : (
              <>
                Satu keping
                <br />
                per langkah.
              </>
            )}
          </p>
          <hr className="mt-4 border-rose/35" />
          <DaftarLangkah
            className="mt-5"
            langkah={JUDUL_LANGKAH.map((label, i) => ({
              label,
              status: i + 1 < langkah ? "selesai" : i + 1 === langkah ? "aktif" : "berikutnya",
            }))}
          />
          <p className="mt-10 text-[0.9375rem]">
            Biaya keanggotaan <span className="text-[1.25rem] font-semibold">{biaya}</span> per tahun.
          </p>
        </div>
      </div>
      <PuzzleStack
        sebagai="ol"
        aria-label="Langkah pendaftaran"
        keping={keping}
        data-dimuat={dimuat ? "ya" : "belum"}
        className={cn(dipulihkan && "pulih-draf")}
      />
    </div>
  );
}


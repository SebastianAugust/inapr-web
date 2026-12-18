"use client";

import { useActionState, useRef, useState, type ReactNode } from "react";
import { JudulKeping } from "@/components/publik";
import { PuzzleStack } from "@/components/puzzle";
import { KartuHasil } from "@/components/sertifikat";
import { kelasTombol, Tombol, TombolTautan } from "@/components/ui/tombol";
import { cn } from "@/lib/cn";
import { UnggahBerkas } from "@/components/ui/unggah-berkas";
import { kompresGambar } from "@/lib/kompresi-peramban";
import { ACCEPT } from "@/lib/pendaftaran/skema";
import { HARI_KERJA_PERIKSA } from "@/lib/pendaftaran/teks";
import { kirimBuktiPerpanjangan, type HasilPerpanjang } from "./actions";

export type DataPerpanjang = {
  nomorAnggota: string;
  berlakuSampai: string;
  setelahDiperpanjang: string;
  biaya: string;
  rekening: { bank: string; nomor: string; pemilik: string };
  batasUnggahByte: number;
};

/** H4 kartu hijau "Bukti pembayaran kami terima" (pratinjau di kanan sebelum dikirim, hasil setelah dikirim). */
export function KartuTerkirim({ eyebrow = "Setelah dikirim" }: { eyebrow?: string }) {
  return (
    <KartuHasil nada="sukses" eyebrow={eyebrow} judul="Bukti pembayaran kami terima">
      <p className="mt-3 text-[1.0625rem] leading-relaxed text-tinta-lembut">
        Pengurus memeriksa dalam {HARI_KERJA_PERIKSA} hari kerja. Begitu disetujui, kartu barumu dikirim ke email dan bisa diunduh dari halaman
        anggota.
      </p>
      <TombolTautan href="/akun" varian="outline" className="mt-5">
        Kembali ke halaman anggota
      </TombolTautan>
    </KartuHasil>
  );
}

function Baris({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,150px)_1fr] items-baseline gap-4 border-t border-tinta/15 py-3 sm:grid-cols-[186px_1fr]">
      <dt className="text-[1rem] text-tinta-lembut">{label}</dt>
      <dd className="text-[1rem] text-tinta">{children}</dd>
    </div>
  );
}

/** H4: langkah 1 ringkasan, langkah 2 unggah bukti; kanan "Keadaan sesudahnya". */
export function FormPerpanjang({ d }: { d: DataPerpanjang }) {
  const [state, aksi, menunggu] = useActionState<HasilPerpanjang, FormData>(kirimBuktiPerpanjangan, { status: "awal" });
  const [langkah, setLangkah] = useState<1 | 2>(1);
  const judulLangkah2 = useRef<HTMLHeadingElement>(null);
  const tombolLanjut = useRef<HTMLButtonElement>(null);

  if (state.status === "terkirim") {
    return (
      <div className="max-w-[600px]">
        <KartuTerkirim eyebrow="Terkirim" />
      </div>
    );
  }

  const langkah1 = (
    <div>
      <JudulKeping eyebrow="Langkah 1 dari 2" judul="Ringkasan perpanjangan" />
      <dl className="mt-5">
        <Baris label="No. anggota">
          <span className="font-mono">{d.nomorAnggota}</span>
        </Baris>
        <Baris label="Berlaku sampai">{d.berlakuSampai}</Baris>
        <Baris label="Setelah diperpanjang">{d.setelahDiperpanjang}</Baris>
        <Baris label="Biaya">
          <span className="text-[1.75rem] leading-none font-semibold tracking-[-0.02em]">{d.biaya}</span>
        </Baris>
      </dl>
      {langkah === 1 && (
        <button
          type="button"
          ref={tombolLanjut}
          className={cn(kelasTombol(), "mt-7")}
          onClick={() => {
            setLangkah(2);
            requestAnimationFrame(() => judulLangkah2.current?.focus());
          }}
        >
          Lanjut ke pembayaran
        </button>
      )}
    </div>
  );

  const rek = d.rekening;
  const langkah2 = (
    <form action={aksi} noValidate>
      <p className="eyebrow text-[0.75rem] text-crimson">Langkah 2 dari 2</p>
      <h2 ref={judulLangkah2} tabIndex={-1} className="mt-1.5 text-[1.5rem] leading-[1.2] font-semibold tracking-[-0.01em] text-tinta outline-none lg:text-[1.75rem]">
        Bayar dan unggah bukti
      </h2>
      {langkah === 1 ? (
        <p className="mt-3 text-[1rem] text-tinta-lembut">Periksa ringkasan di atas, lalu lanjut ke pembayaran.</p>
      ) : (
        <>
          <p className="mt-3 text-[1.0625rem] leading-relaxed text-tinta">
            Transfer {d.biaya} ke{" "}
            <strong className="font-semibold">
              {rek.bank || "[Nama bank]"} {rek.nomor || "[Nomor rekening]"}
            </strong>{" "}
            a.n. {rek.pemilik || "[Nama pemilik]"}.
          </p>
          <UnggahBerkas
            name="bukti"
            label="Bukti pembayaran"
            accept={ACCEPT.bukti}
            batasByte={d.batasUnggahByte}
            prosesBerkas={kompresGambar}
            galat={state.status === "galat" ? state.galatBukti : undefined}
            required
            className="mt-6"
          />
          <p className="mt-3 text-[0.875rem] text-teks-sekunder">Nomor anggota tetap sama. Masa berlaku bertambah setelah pembayaran diperiksa.</p>
          <div className="mt-7 flex flex-wrap gap-3.5">
            <Tombol
              varian="outline"
              onClick={() => {
                setLangkah(1);
                requestAnimationFrame(() => tombolLanjut.current?.focus());
              }}
            >
              Kembali
            </Tombol>
            <Tombol type="submit" disabled={menunggu}>
              {menunggu ? "Mengirim…" : "Kirim bukti"}
            </Tombol>
          </div>
          <p role="status" aria-live="polite" className="mt-3 min-h-5 text-[0.875rem] font-semibold text-bahaya-tua">
            {state.status === "galat" ? state.pesan : ""}
          </p>
        </>
      )}
    </form>
  );

  return (
    <div className="grid items-start gap-x-[60px] gap-y-10 lg:grid-cols-[minmax(0,700px)_minmax(0,420px)]">
      <PuzzleStack
        posisiTonjolan="kiri"
        keping={[
          { kunci: "1", isi: langkah1, warna: 1, sudut: "kiri-atas", kelasIsi: "lg:px-[38px]! lg:py-[34px]!" },
          { kunci: "2", isi: langkah2, warna: 2, sudut: "kanan-atas", kelasIsi: "lg:px-[38px]! lg:pb-[34px]!" },
        ]}
      />
      <div>
        <p className="eyebrow mb-4 text-teks-terang">Keadaan sesudahnya</p>
        <KartuTerkirim />
      </div>
    </div>
  );
}

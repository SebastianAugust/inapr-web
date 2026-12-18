"use client";

import { useEffect, useId, useMemo, useRef, useState, type DragEvent } from "react";
import { cn } from "@/lib/cn";
import { BATAS_UNGGAH_BYTE, formatUkuran, jenisDiterima, labelJenis } from "@/lib/unggah";
import { IkonBerkas } from "./ikon";
import { kelasTombol } from "./tombol";

type UnggahBerkasProps = {
  name: string;
  label: string;
  /** Daftar MIME/ekstensi yang diterima, mis. "image/jpeg,image/png,application/pdf". */
  accept?: string;
  batasByte?: number;
  /** Galat dari server; galat klien (jenis/ukuran) ditampilkan sendiri. */
  galat?: string;
  required?: boolean;
  disabled?: boolean;
  onBerkasBerubah?: (berkas: File | null) => void;
  /**
   * Mode terkontrol: berkas yang ditampilkan diambil dari prop ini (mis. disimpan induk saat pindah langkah).
   * Bila tidak diisi, komponen menyimpan berkasnya sendiri.
   */
  berkas?: File | null;
  /**
   * Olah berkas sebelum batas ukuran dicek (mis. kompresi gambar di peramban). Galat yang dilempar ditampilkan
   * sebagai "berkas gagal diproses".
   */
  prosesBerkas?: (berkas: File) => Promise<File>;
  className?: string;
};

/**
 * Area tarik-dan-lepas untuk satu berkas (N2: bukti pembayaran). Memakai <input type="file"> asli
 * sehingga ikut terkirim di formulir biasa; berkas yang dilepas dimasukkan ke input itu.
 */
export function UnggahBerkas({
  name,
  label,
  accept = "image/jpeg,image/png,application/pdf",
  batasByte = BATAS_UNGGAH_BYTE,
  galat,
  required,
  disabled,
  onBerkasBerubah,
  berkas: berkasTerkontrol,
  prosesBerkas,
  className,
}: UnggahBerkasProps) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [berkasSendiri, setBerkas] = useState<File | null>(null);
  const berkas = berkasTerkontrol !== undefined ? berkasTerkontrol : berkasSendiri;
  const [galatKlien, setGalatKlien] = useState<string | null>(null);
  const [diseret, setDiseret] = useState(false);
  const [memproses, setMemproses] = useState(false);

  // Pratinjau gambar lewat URL blob, dilepas saat berkas berganti atau komponen dilepas.
  const pratinjau = useMemo(() => (berkas && berkas.type.startsWith("image/") ? URL.createObjectURL(berkas) : null), [berkas]);
  useEffect(
    () => () => {
      if (pratinjau) URL.revokeObjectURL(pratinjau);
    },
    [pratinjau],
  );

  const jenis = labelJenis(accept);
  const pesanGalat = galatKlien ?? galat;

  async function terapkan(masuk: File | null) {
    let f = masuk;
    if (f && !jenisDiterima(f, accept)) {
      setGalatKlien(`Jenis berkas tidak didukung. Gunakan ${jenis}.`);
      kosongkanInput();
      return;
    }
    if (f && prosesBerkas) {
      setMemproses(true);
      try {
        f = await prosesBerkas(f);
      } catch {
        setGalatKlien("Berkas gagal diproses. Coba berkas lain.");
        kosongkanInput();
        return;
      } finally {
        setMemproses(false);
      }
    }
    if (f && f.size > batasByte) {
      setGalatKlien(`Berkas terlalu besar (${formatUkuran(f.size)}). Maksimal ${formatUkuran(batasByte)}.`);
      kosongkanInput();
      return;
    }
    setGalatKlien(null);
    setBerkas(f);
    onBerkasBerubah?.(f);
  }

  function kosongkanInput() {
    if (inputRef.current) inputRef.current.value = "";
    setBerkas(null);
    onBerkasBerubah?.(null);
  }

  function lepas(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDiseret(false);
    if (disabled) return;
    const f = e.dataTransfer.files[0];
    if (!f) return;
    if (e.dataTransfer.files.length > 1) {
      setGalatKlien("Pilih satu berkas saja.");
      return;
    }
    // Masukkan ke input asli agar ikut terkirim bersama formulir.
    if (inputRef.current) {
      const dt = new DataTransfer();
      dt.items.add(f);
      inputRef.current.files = dt.files;
    }
    void terapkan(f);
  }

  const idGalat = `${id}-galat`;
  const idKet = `${id}-ket`;

  return (
    <div className={className}>
      <label htmlFor={id} className="block text-[0.8125rem] leading-snug font-semibold text-crimson">
        {label}
        {required && <span className="sr-only"> (wajib)</span>}
      </label>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) setDiseret(true);
        }}
        onDragLeave={() => setDiseret(false)}
        onDrop={lepas}
        className={cn(
          "mt-1.5 rounded-[20px] border-2 border-dashed px-5 py-8 text-center transition-colors",
          // Input asli tersembunyi (sr-only); cincin fokus ditampilkan di area ini.
          "has-[input:focus-visible]:outline-3 has-[input:focus-visible]:outline-offset-2 has-[input:focus-visible]:outline-tinta",
          pesanGalat ? "border-bahaya" : "border-tinta-lembut",
          diseret ? "bg-rose" : "bg-rose-muda/70",
          disabled && "opacity-60",
        )}
      >
        <input
          ref={inputRef}
          id={id}
          name={name}
          type="file"
          accept={accept}
          required={required}
          disabled={disabled || memproses}
          className="sr-only"
          aria-invalid={pesanGalat ? true : undefined}
          aria-describedby={cn(idKet, pesanGalat && idGalat)}
          onChange={(e) => void terapkan(e.currentTarget.files?.[0] ?? null)}
        />
        {memproses ? (
          <p role="status" className="py-6 font-semibold text-tinta">
            Memproses berkas…
          </p>
        ) : berkas ? (
          <div className="flex flex-col items-center gap-4 sm:flex-row sm:text-left">
            {pratinjau ? (
              // eslint-disable-next-line @next/next/no-img-element -- pratinjau lokal (blob:), bukan aset situs
              <img src={pratinjau} alt="" className="size-20 shrink-0 rounded-[10px] object-cover" />
            ) : (
              <span className="inline-flex size-20 shrink-0 items-center justify-center rounded-[10px] bg-rose text-crimson">
                <IkonBerkas ukuran={32} />
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold text-tinta">{berkas.name}</p>
              <p id={idKet} className="text-[0.8125rem] text-teks-sekunder">
                {formatUkuran(berkas.size)}
              </p>
            </div>
            <div className="flex gap-2">
              <label htmlFor={id} className={cn(kelasTombol({ varian: "outline", ukuran: "kecil" }), "cursor-pointer")}>
                Ganti
              </label>
              <button
                type="button"
                className={kelasTombol({ varian: "teks" })}
                onClick={() => {
                  setGalatKlien(null);
                  kosongkanInput();
                }}
              >
                Hapus
              </button>
            </div>
          </div>
        ) : (
          <>
            <p className="font-semibold text-tinta">Tarik berkas ke sini, atau pilih dari perangkat</p>
            <p id={idKet} className="mt-1 text-[0.8125rem] text-teks-sekunder">
              1 berkas, maksimal {formatUkuran(batasByte)}.
            </p>
            <label
              htmlFor={id}
              className={cn(
                kelasTombol({ varian: "outline", ukuran: "kecil" }),
                "mt-4 cursor-pointer",
              )}
            >
              Pilih berkas
            </label>
          </>
        )}
      </div>
      {pesanGalat && (
        <p id={idGalat} role="alert" className="mt-1.5 text-[0.8125rem] leading-snug font-semibold text-bahaya-tua">
          {pesanGalat}
        </p>
      )}
    </div>
  );
}

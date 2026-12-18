"use client";

import { useId, useRef, useState } from "react";
import { IsiKaya } from "@/components/publik/teks-kaya";
import { cn } from "@/lib/cn";

const KELAS_ALAT =
  "sentuh inline-flex min-h-9 min-w-9 items-center justify-center rounded-[8px] border-2 border-rose-pucat bg-putih px-3 text-[0.9375rem] font-semibold text-tinta transition-colors hover:border-crimson/60 aria-pressed:border-crimson aria-pressed:bg-rose-muda";

/**
 * Isi berita (B7): textarea markdown sederhana dengan tombol B, I, Tautan, Daftar, dan pratinjau tampilan publik.
 * Tombol hanya menyisipkan penanda teks (**tebal**, *miring*, [teks](https://), "- "), jadi isi tetap bisa diketik
 * manual. Textarea tetap ada di formulir saat pratinjau dibuka, sehingga isinya ikut terkirim.
 */
export function EditorIsi({ name, label, defaultValue, galat }: { name: string; label: string; defaultValue: string; galat?: string }) {
  const id = useId();
  const ref = useRef<HTMLTextAreaElement>(null);
  const [teks, setTeks] = useState(defaultValue);
  const [pratinjau, setPratinjau] = useState(false);

  function ganti(berikut: string, awal: number, akhir: number) {
    setTeks(berikut);
    requestAnimationFrame(() => {
      const t = ref.current;
      if (!t) return;
      t.focus();
      t.setSelectionRange(awal, akhir);
    });
  }

  function bungkus(penanda: string, contoh: string) {
    const t = ref.current;
    if (!t) return;
    const { selectionStart: a, selectionEnd: b, value: v } = t;
    const isi = v.slice(a, b) || contoh;
    ganti(v.slice(0, a) + penanda + isi + penanda + v.slice(b), a + penanda.length, a + penanda.length + isi.length);
  }

  function tautan() {
    const t = ref.current;
    if (!t) return;
    const { selectionStart: a, selectionEnd: b, value: v } = t;
    const isi = v.slice(a, b) || "teks tautan";
    const sisip = `[${isi}](https://)`;
    const posUrl = a + isi.length + 3;
    ganti(v.slice(0, a) + sisip + v.slice(b), posUrl, posUrl + "https://".length);
  }

  function daftar() {
    const t = ref.current;
    if (!t) return;
    const { selectionStart: a, selectionEnd: b, value: v } = t;
    const awalBaris = v.lastIndexOf("\n", a - 1) + 1;
    const blok = v.slice(awalBaris, b) || "";
    const baru = (blok || "butir").split("\n").map((l) => (/^\s*[-*]\s+/.test(l) ? l : `- ${l}`)).join("\n");
    ganti(v.slice(0, awalBaris) + baru + v.slice(b), awalBaris, awalBaris + baru.length);
  }

  return (
    <div>
      <label htmlFor={id} className="block text-[0.8125rem] leading-snug font-semibold text-crimson">
        {label}
      </label>
      <div role="toolbar" aria-label="Format isi" aria-controls={id} className="mt-2.5 flex flex-wrap gap-2">
        <button type="button" className={KELAS_ALAT} onClick={() => bungkus("**", "teks tebal")} disabled={pratinjau} aria-label="Tebal">
          B
        </button>
        <button type="button" className={cn(KELAS_ALAT, "italic")} onClick={() => bungkus("*", "teks miring")} disabled={pratinjau} aria-label="Miring">
          I
        </button>
        <button type="button" className={KELAS_ALAT} onClick={tautan} disabled={pratinjau}>
          Tautan
        </button>
        <button type="button" className={KELAS_ALAT} onClick={daftar} disabled={pratinjau}>
          Daftar
        </button>
        <button type="button" className={cn(KELAS_ALAT, "ml-auto")} aria-pressed={pratinjau} onClick={() => setPratinjau((p) => !p)}>
          Pratinjau
        </button>
      </div>
      <textarea
        ref={ref}
        id={id}
        name={name}
        value={teks}
        onChange={(e) => setTeks(e.target.value)}
        hidden={pratinjau}
        rows={7}
        maxLength={100_000}
        placeholder="Tulis isi berita di sini."
        aria-invalid={galat ? true : undefined}
        aria-describedby={galat ? `${id}-galat` : `${id}-petunjuk`}
        className={cn(
          "mt-2.5 block min-h-[160px] w-full resize-y rounded-[14px] border-2 bg-putih px-4 py-3 text-[1rem] leading-relaxed text-tinta focus:border-crimson",
          galat ? "border-bahaya" : "border-rose-pucat",
        )}
      />
      {pratinjau && (
        <div className="mt-2.5 min-h-[160px] rounded-[14px] border-2 border-dashed border-rose-pucat bg-putih px-4 py-3 text-[1rem] leading-relaxed text-tinta-lembut" aria-live="polite">
          {teks.trim() ? <IsiKaya teks={teks} /> : <p className="text-teks-sekunder">Belum ada isi.</p>}
        </div>
      )}
      <p id={`${id}-petunjuk`} className="mt-1.5 text-[0.8125rem] text-teks-sekunder">
        Paragraf dipisah baris kosong. Baris berawalan &gt; menjadi kutipan.
      </p>
      {galat && (
        <p id={`${id}-galat`} className="mt-1.5 text-[0.8125rem] font-semibold text-bahaya-tua">
          {galat}
        </p>
      )}
    </div>
  );
}

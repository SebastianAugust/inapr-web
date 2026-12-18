"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/cn";
import { IkonCentang, IkonInfo, IkonSilang } from "./ikon";

export type NadaToast = "sukses" | "bahaya" | "info";

type Toast = { id: number; pesan: string; nada: NadaToast };
type OpsiToast = { pesan: string; nada?: NadaToast; durasiMs?: number };

const KonteksToast = createContext<((opsi: OpsiToast) => void) | null>(null);

/** Pasang sekali di layout; komponen klien memanggil `useToast()`. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [daftar, setDaftar] = useState<Toast[]>([]);
  const urutan = useRef(0);
  const pewaktu = useRef(new Map<number, ReturnType<typeof setTimeout>>());

  const tutup = useCallback((id: number) => {
    setDaftar((d) => d.filter((t) => t.id !== id));
    const w = pewaktu.current.get(id);
    if (w) clearTimeout(w);
    pewaktu.current.delete(id);
  }, []);

  const tampilkan = useCallback(
    ({ pesan, nada = "info", durasiMs = 5000 }: OpsiToast) => {
      const id = ++urutan.current;
      setDaftar((d) => [...d.slice(-3), { id, pesan, nada }]);
      pewaktu.current.set(
        id,
        setTimeout(() => tutup(id), durasiMs),
      );
    },
    [tutup],
  );

  useEffect(() => {
    const semua = pewaktu.current;
    return () => semua.forEach((w) => clearTimeout(w));
  }, []);

  const nilai = useMemo(() => tampilkan, [tampilkan]);

  return (
    <KonteksToast.Provider value={nilai}>
      {children}
      {/* Dua wilayah live: galat diumumkan segera (assertive), lainnya sopan (polite). */}
      <div className="pointer-events-none fixed inset-x-4 bottom-4 z-50 flex flex-col items-end gap-3 sm:inset-x-auto sm:right-6 sm:bottom-6">
        <div role="status" aria-live="polite" className="flex flex-col items-end gap-3">
          {daftar.filter((t) => t.nada !== "bahaya").map((t) => (
            <ItemToast key={t.id} toast={t} onTutup={tutup} />
          ))}
        </div>
        <div role="alert" aria-live="assertive" className="flex flex-col items-end gap-3">
          {daftar.filter((t) => t.nada === "bahaya").map((t) => (
            <ItemToast key={t.id} toast={t} onTutup={tutup} />
          ))}
        </div>
      </div>
    </KonteksToast.Provider>
  );
}

const NADA: Record<NadaToast, string> = {
  sukses: "border-l-sukses",
  bahaya: "border-l-bahaya",
  info: "border-l-crimson",
};

function ItemToast({ toast, onTutup }: { toast: Toast; onTutup: (id: number) => void }) {
  const Ikon = toast.nada === "sukses" ? IkonCentang : IkonInfo;
  return (
    <div
      className={cn(
        "pointer-events-auto flex w-full max-w-sm animate-[toast-masuk_200ms_ease-out] items-start gap-3 rounded-[14px] border-l-[6px] bg-putih py-3.5 pr-2 pl-4 text-tinta shadow-kartu-gelap",
        NADA[toast.nada],
      )}
    >
      <Ikon className={cn("mt-0.5 shrink-0", toast.nada === "bahaya" ? "text-bahaya" : toast.nada === "sukses" ? "text-sukses-tua" : "text-crimson")} />
      <p className="flex-1 text-[0.9375rem] leading-snug">{toast.pesan}</p>
      <button
        type="button"
        onClick={() => onTutup(toast.id)}
        aria-label="Tutup pemberitahuan"
        className="-my-1.5 inline-flex size-9 shrink-0 items-center justify-center rounded-full hover:bg-tinta/[0.07]"
      >
        <IkonSilang ukuran={18} />
      </button>
    </div>
  );
}

export function useToast() {
  const ctx = useContext(KonteksToast);
  if (!ctx) throw new Error("useToast harus dipakai di dalam <ToastProvider>.");
  return ctx;
}

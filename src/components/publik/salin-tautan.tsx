"use client";

import { useState } from "react";

/** Tombol "Salin tautan" di bagian Bagikan (G9). */
export function SalinTautan({ url, className }: { url: string; className?: string }) {
  const [status, setStatus] = useState<"awal" | "disalin" | "gagal">("awal");
  async function salin() {
    try {
      await navigator.clipboard.writeText(url);
      setStatus("disalin");
    } catch {
      setStatus("gagal");
    }
  }
  return (
    <>
      <button type="button" onClick={salin} className={className}>
        {status === "disalin" ? "Tautan disalin" : "Salin tautan"}
      </button>
      <span role="status" className="sr-only">
        {status === "disalin" ? "Tautan disalin ke papan klip." : status === "gagal" ? "Tautan gagal disalin. Salin dari bilah alamat." : ""}
      </span>
    </>
  );
}

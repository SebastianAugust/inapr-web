import { JudulKeping } from "@/components/publik";
import { PuzzlePiece } from "@/components/puzzle";
import { Input } from "@/components/ui/field";
import { Tombol } from "@/components/ui/tombol";

/** Kartu "Periksa keaslian sertifikat" (H3). Formulir GET biasa: berfungsi tanpa JavaScript. */
export function FormVerifikasi({ kode, autoFocus }: { kode?: string; autoFocus?: boolean }) {
  return (
    <PuzzlePiece warna={1} sudut="kiri-atas" className="max-w-[700px]" kelasIsi="lg:px-[38px]! lg:py-[32px]!">
      <form action="/sertifikat" method="get" role="search" aria-label="Verifikasi sertifikat">
        <JudulKeping eyebrow="Verifikasi" judul="Periksa keaslian sertifikat" />
        <Input
          name="kode"
          label="Kode sertifikat"
          placeholder="SERT-XXXXXXXXXX"
          defaultValue={kode}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          required
          maxLength={40}
          autoFocus={autoFocus}
          petunjuk="Kode ada di bawah QR pada sertifikat. Memindai QR membuka halaman ini langsung."
          className="mt-5"
        />
        <Tombol type="submit" className="mt-7">
          Periksa
        </Tombol>
      </form>
    </PuzzlePiece>
  );
}

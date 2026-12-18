import type { Metadata } from "next";
import { JudulKeping, KELAS_HALAMAN, KepalaHalaman, TautanNilai } from "@/components/publik";
import { PuzzlePiece, PuzzleStack } from "@/components/puzzle";
import { KONTAK } from "@/lib/navigasi";
import { FormKontak } from "./form-kontak";

export const metadata: Metadata = {
  title: "Kontak",
  description: "Hubungi sekretariat INAPR untuk pertanyaan soal keanggotaan, kegiatan, atau kerja sama.",
  alternates: { canonical: "/kontak" },
};

function Baris({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="border-t border-tinta/15 py-3.5">
      <dt className="eyebrow text-[0.75rem] text-teks-sekunder">{label}</dt>
      <dd className="mt-1 text-[1.0625rem] text-tinta">{children}</dd>
    </div>
  );
}

const sekretariat = (
  <section aria-labelledby="judul-sekretariat">
    <JudulKeping eyebrow="Sekretariat" judul="Hubungi INAPR" id="judul-sekretariat" />
    <dl className="mt-3 [&>div:last-child]:pb-0">
      <Baris label="Email">
        {/^[^\s@[\]]+@[^\s@]+$/.test(KONTAK.email) ? (
          <a href={`mailto:${KONTAK.email}`} className="hover:underline">
            {KONTAK.email}
          </a>
        ) : (
          KONTAK.email
        )}
      </Baris>
      <Baris label="Telepon">{KONTAK.telepon}</Baris>
      <Baris label="Alamat">{KONTAK.alamat}</Baris>
      <Baris label="Jam layanan">{KONTAK.jamLayanan}</Baris>
      <Baris label="Grup Telegram">
        {/^https?:\/\//.test(KONTAK.grupTelegram) ? (
          <TautanNilai nilai={KONTAK.grupTelegram} className="underline">
            Gabung grup
          </TautanNilai>
        ) : (
          KONTAK.grupTelegram
        )}
      </Baris>
    </dl>
  </section>
);

const peta = (
  <div
    role="img"
    aria-label="Peta lokasi sekretariat (belum tersedia)"
    className="flex aspect-[387/300] w-full items-center justify-center rounded-tl-[12px] rounded-tr-[28px] rounded-br-[12px] rounded-bl-[12px] bg-[linear-gradient(135deg,#ecc1cb_0%,#e6a9b8_100%)] text-[0.9375rem] text-tinta-lembut"
  >
    <span aria-hidden="true">Peta lokasi</span>
  </div>
);

/** Kontak (G7). */
export default function HalamanKontak() {
  return (
    <div className={KELAS_HALAMAN}>
      <KepalaHalaman eyebrow="Kontak" judul="Hubungi kami" deskripsi="Pertanyaan soal keanggotaan, kegiatan, atau kerja sama." />
      <div className="mt-8 grid items-start gap-10 lg:grid-cols-[560px_minmax(0,680px)] lg:gap-[50px]">
        <PuzzleStack
          posisiTonjolan="kiri"
          keping={[
            { kunci: "sekretariat", isi: sekretariat, warna: 1, sudut: "tidak" },
            { kunci: "peta", isi: peta, warna: 2, sudut: "kanan-atas" },
          ]}
        />
        <PuzzlePiece warna={1} sudut="kanan-atas" kelasIsi="lg:px-[38px]! lg:py-[34px]!">
          <JudulKeping eyebrow="Kirim pesan" judul="Tulis untuk kami" />
          <FormKontak />
        </PuzzlePiece>
      </div>
    </div>
  );
}

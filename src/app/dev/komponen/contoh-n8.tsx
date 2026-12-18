// Isi contoh tumpukan keping persis board N8 (langkah 4 dari 4), untuk galeri dan pembanding.
import { PuzzleStack, type DataKeping } from "@/components/puzzle";
import { IkonCentang } from "@/components/ui/ikon";
import { KotakCentang } from "@/components/ui/field";
import { Tombol } from "@/components/ui/tombol";

function Ringkasan({ judul, isi }: { judul: string; isi: string }) {
  return (
    <div className="flex items-center gap-4 text-tinta">
      <span className="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-crimson text-rose-muda">
        <IkonCentang ukuran={16} strokeWidth={2.5} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[1.25rem] leading-tight font-semibold">{judul}</p>
        <p className="mt-1 truncate text-[0.9375rem] text-teks-sekunder">{isi}</p>
      </div>
      <a href="#" className="text-[1.0625rem] font-semibold text-crimson underline decoration-2 underline-offset-[7px]">
        Ubah
      </a>
    </div>
  );
}

const BARIS: Array<[string, string]> = [
  ["Nama", "Anindya Putri, M.Kom."],
  ["Email", "anindya.putri@kampus.ac.id"],
  ["Asal institusi", "Universitas [Nama]"],
  ["No. HP", "08xx-xxxx-xxxx"],
  ["Area riset", "Visi komputer, Pembelajaran mesin"],
  ["Profil singkat", "Dosen di [Prodi], meneliti pengenalan citra untuk deteksi penyakit tanaman."],
  ["Pembayaran", "Rp100.000 · bukti-transfer.jpg"],
];

function Tinjau() {
  return (
    <div className="text-tinta">
      <p className="eyebrow text-crimson">Langkah 4 dari 4</p>
      <h2 className="mt-2 text-judul font-semibold tracking-[-0.01em]">Tinjau dan kirim</h2>
      <p className="mt-2 text-teks-sekunder">Periksa sekali lagi. Setelah dikirim, data tidak bisa kamu ubah sendiri.</p>
      <dl className="mt-6 border-t border-tinta/15">
        {BARIS.map(([k, v]) => (
          <div key={k} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 border-b border-tinta/15 py-3.5 sm:grid-cols-[166px_minmax(0,1fr)_auto]">
            <dt className="col-span-2 text-[0.9375rem] text-teks-sekunder sm:col-span-1">{k}</dt>
            <dd className="font-semibold break-words">{v}</dd>
            <dd>
              <a href="#" className="text-[0.9375rem] font-semibold text-crimson underline decoration-2 underline-offset-[6px]">
                Ubah
              </a>
            </dd>
          </div>
        ))}
      </dl>
      <div className="mt-5 flex flex-col gap-4">
        <KotakCentang name="setuju" label="Saya sudah membaca dan setuju dengan Kebijakan privasi. (wajib)" defaultChecked />
        <KotakCentang name="direktori" label="Tampilkan nama dan institusi saya di direktori anggota publik. (opsional)" defaultChecked />
      </div>
      <div className="mt-7 flex flex-wrap gap-3.5">
        <Tombol varian="outline">Kembali</Tombol>
        <Tombol>Kirim pendaftaran</Tombol>
      </div>
    </div>
  );
}

export const KEPING_N8: DataKeping[] = [
  { kunci: "data-diri", sudut: "tidak", rapat: true, isi: <Ringkasan judul="Data diri" isi="Anindya Putri · anindya@kampus.ac.id · Universitas [Nama]" /> },
  { kunci: "profil", rapat: true, isi: <Ringkasan judul="Profil" isi="2 area riset · foto terunggah" /> },
  { kunci: "pembayaran", rapat: true, isi: <Ringkasan judul="Pembayaran" isi="bukti-transfer.jpg · 1,2 MB" /> },
  { kunci: "tinjau", "aria-current": "step", isi: <Tinjau /> },
];

/** Sudut N8: keping 1 tanpa sudut besar, lalu kanan-atas, kanan-bawah, kiri-bawah. */
export function TumpukanN8() {
  return (
    <PuzzleStack
      sebagai="ol"
      aria-label="Langkah pendaftaran"
      keping={KEPING_N8.map((k, i) => (i === 0 ? k : { ...k, sudut: (["kanan-atas", "kanan-bawah", "kiri-bawah"] as const)[i - 1] }))}
    />
  );
}

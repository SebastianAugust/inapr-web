import { hanyaDev } from "../../hanya-dev";
import { PublikShell } from "@/components/layout";
import { PetaPuzzle } from "@/components/peta";
import { DaftarLangkah, IndikatorLangkah } from "@/components/ui/indikator-langkah";
import { TumpukanN8 } from "../contoh-n8";

/** Tiruan board N8 pada lebar 1440 untuk dibandingkan berdampingan dengan docs/design/N8.jpg. */
export default function PembandingN8() {
  hanyaDev();
  return (
    <PublikShell>
      <div className="wadah pt-[62px] pb-24">
        <p className="eyebrow">Keanggotaan INAPR</p>
        <h1 className="mt-2 text-tampilan font-semibold tracking-[-0.02em]">Daftar jadi anggota</h1>
        <div className="mt-8 grid gap-10 lg:grid-cols-[400px_780px] lg:gap-[60px]">
          <div>
            <PetaPuzzle className="mt-2" />
            <IndikatorLangkah langkah={4} className="mt-10" />
            <p className="mt-5 text-[2rem] leading-[1.15] font-semibold tracking-[-0.01em]">
              Keping terakhir,
              <br />
              tinggal kirim.
            </p>
            <hr className="mt-4 border-rose/35" />
            <DaftarLangkah
              className="mt-5"
              langkah={[
                { label: "Data diri", status: "selesai" },
                { label: "Profil", status: "selesai" },
                { label: "Pembayaran", status: "selesai" },
                { label: "Tinjau dan kirim", status: "aktif" },
              ]}
            />
            <p className="mt-10 text-[0.9375rem]">
              Biaya keanggotaan <span className="text-[1.25rem] font-semibold">Rp100.000</span> per tahun.
            </p>
            <p className="text-[0.9375rem] text-teks-terang-lembut">[Sesuaikan, biaya diatur admin]</p>
          </div>
          <TumpukanN8 />
        </div>
      </div>
    </PublikShell>
  );
}

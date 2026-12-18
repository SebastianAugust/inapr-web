import { hanyaDev } from "../../hanya-dev";
import Link from "next/link";
import { AnggotaShell } from "@/components/layout";
import { PuzzleStack } from "@/components/puzzle";

export default function ContohAnggota() {
  hanyaDev();
  return (
    <AnggotaShell
      judul="Halo, Anindya."
      keterangan={
        <>
          Anggota sejak [TGL] [Bulan] [Tahun].{" "}
          <Link href="#" className="ml-3 font-semibold underline decoration-2 underline-offset-[7px]">
            Keluar
          </Link>
        </>
      }
    >
      <div className="max-w-[682px]">
        <PuzzleStack
          keping={[
            { kunci: "kartu", isi: <p className="eyebrow text-crimson">Kartu anggota</p> },
            { kunci: "sertifikat", isi: <p className="eyebrow text-crimson">Sertifikat saya</p> },
          ]}
        />
      </div>
    </AnggotaShell>
  );
}

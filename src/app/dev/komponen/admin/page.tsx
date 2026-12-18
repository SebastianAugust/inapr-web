import { hanyaDev } from "../../hanya-dev";
import { AdminShell } from "@/components/layout";

export default function ContohAdmin() {
  hanyaDev();
  return (
    <AdminShell aktif="ringkasan" pengguna={{ nama: "Rahmat Hidayat", peran: "superadmin" }} jumlahMenunggu={7}>
      <p className="eyebrow text-teks-sekunder">Ringkasan</p>
      <h1 className="mt-1 text-[2.25rem] leading-tight font-semibold tracking-[-0.01em]">Selamat sore, Rahmat</h1>
      <p className="mt-6 max-w-xl text-teks-sekunder">Contoh isi. Kerangka mengikuti board B1; isi halaman ringkasan dibuat di tugas admin.</p>
    </AdminShell>
  );
}

import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { KELAS_HALAMAN, KepalaHalaman, Memuat } from "@/components/publik";
import { BarisData, KartuHasil } from "@/components/sertifikat";
import { getDb } from "@/db";
import { KONTAK } from "@/lib/navigasi";
import { formatTanggalKalender } from "@/lib/publik/format";
import { normalkanKodeKartu } from "@/lib/sertifikat/aturan";
import { cekKartu } from "@/lib/sertifikat/layanan";

export const metadata: Metadata = { title: "Cek kartu anggota", robots: { index: false } };

async function Hasil({ params }: { params: PageProps<"/anggota/cek/[kode]">["params"] }) {
  await connection();
  const { kode: mentah } = await params;
  const kode = normalkanKodeKartu(mentah);
  const d = kode ? await cekKartu(getDb(), kode) : null;
  if (!d) {
    return (
      <KartuHasil nada="bahaya" judul="Kartu tidak ditemukan." ikon className="mt-8 max-w-[560px]">
        <p className="mt-4 text-[1.0625rem] leading-relaxed text-tinta-lembut">
          Kode di kartu ini tidak terdaftar. Kartu itu mungkin tidak diterbitkan INAPR. Laporkan ke {KONTAK.email}.
        </p>
      </KartuHasil>
    );
  }
  // Sama seperti H3: hanya nama, nomor, dan masa berlaku; tanpa email, institusi, atau foto.
  return (
    <KartuHasil
      nada={d.aktif ? "sukses" : "peringatan"}
      sudut="kiri-atas"
      judul={d.aktif ? "Anggota aktif." : "Keanggotaan sudah berakhir."}
      ikon={d.aktif}
      className="mt-8 max-w-[600px]"
    >
      <BarisData
        baris={[
          ["Nama", d.nama],
          ["No. anggota", <span key="nomor" className="font-mono">{d.nomorAnggota}</span>],
          ["Berlaku sampai", formatTanggalKalender(d.berlakuSampai)],
        ]}
      />
      <p className="mt-5 text-[0.9375rem] text-tinta-lembut">Hanya nama, nomor anggota, dan masa berlaku yang ditampilkan.</p>
    </KartuHasil>
  );
}

/** Tujuan QR kartu anggota (N5): memeriksa keaslian dan masa berlaku kartu. */
export default function HalamanCekKartu({ params }: PageProps<"/anggota/cek/[kode]">) {
  return (
    <div className={KELAS_HALAMAN}>
      <KepalaHalaman eyebrow="Kartu anggota" judul="Cek kartu anggota" deskripsi="Memeriksa apakah kartu anggota INAPR asli dan masih berlaku." />
      <Suspense fallback={<Memuat tinggi="h-[400px]" className="mt-8 max-w-[600px]" />}>
        <Hasil params={params} />
      </Suspense>
    </div>
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { AnggotaShell } from "@/components/layout";
import { Memuat } from "@/components/publik";
import { KartuHasil } from "@/components/sertifikat";
import { TombolTautan } from "@/components/ui/tombol";
import { getDb } from "@/db";
import { ringkasanAkun } from "@/lib/anggota/layanan";
import { wajibAnggota } from "@/lib/auth/penjaga";
import { ambilPengaturanDaftar } from "@/lib/pendaftaran/data";
import { periodeBiaya } from "@/lib/pendaftaran/teks";
import { formatRupiah, formatTanggalKalender } from "@/lib/publik/format";
import { FormPerpanjang, KartuTerkirim } from "./form-perpanjang";

export const metadata: Metadata = {
  title: "Perpanjang keanggotaan",
  robots: { index: false },
};

async function Deskripsi() {
  const a = await wajibAnggota();
  const r = await ringkasanAkun(getDb(), a.id);
  if (!r) return null;
  return (
    <p className="max-w-[37rem] text-teks-terang">
      Biaya keanggotaan {formatRupiah(r.biaya)} {periodeBiaya(r.lamaBerlakuBulan)}. Nomor anggotamu tidak berubah.
    </p>
  );
}

async function Isi() {
  const a = await wajibAnggota();
  const [r, pengaturan] = await Promise.all([ringkasanAkun(getDb(), a.id), ambilPengaturanDaftar()]);
  if (!r) {
    return <p className="max-w-[640px] text-[1.0625rem] text-teks-terang">Data keanggotaanmu belum lengkap. Hubungi sekretariat INAPR.</p>;
  }
  if (!r.perpanjangan.boleh) {
    return (
      <div className="max-w-[600px]">
        {r.perpanjangan.alasan === "sedang-diperiksa" ? (
          <KartuTerkirim eyebrow="Sedang diperiksa" />
        ) : (
          <KartuHasil nada="rose" eyebrow="Masih aktif" judul="Perpanjangan belum dibuka.">
            <p className="mt-3 text-[1.0625rem] leading-relaxed text-tinta-lembut">
              Keanggotaanmu berlaku sampai {formatTanggalKalender(r.berlakuSampai)}. Perpanjangan dibuka {r.ambangSegeraBerakhirHari} hari sebelum masa
              berlaku berakhir; kami kirim pengingat ke emailmu.
            </p>
            <TombolTautan href="/akun" varian="outline" className="mt-5">
              Kembali ke halaman anggota
            </TombolTautan>
          </KartuHasil>
        )}
      </div>
    );
  }
  return (
    <FormPerpanjang
      d={{
        nomorAnggota: r.nomorAnggota,
        berlakuSampai: formatTanggalKalender(r.berlakuSampai),
        setelahDiperpanjang: formatTanggalKalender(r.berlakuSetelahPerpanjang),
        biaya: formatRupiah(r.biaya),
        rekening: pengaturan.rekening,
        batasUnggahByte: pengaturan.batasUnggahByte,
      }}
    />
  );
}

/** Perpanjangan (H4). Hanya untuk anggota berstatus segera berakhir atau kedaluwarsa; dicek lagi di aksi server. */
export default function HalamanPerpanjang() {
  return (
    <AnggotaShell
      eyebrow="Anggota"
      judul="Perpanjang keanggotaan"
      keterangan={
        <Suspense>
          <Deskripsi />
        </Suspense>
      }
    >
      <Suspense fallback={<Memuat tinggi="h-[520px]" />}>
        <Isi />
      </Suspense>
    </AnggotaShell>
  );
}

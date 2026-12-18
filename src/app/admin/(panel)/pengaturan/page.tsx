import type { Metadata } from "next";
import { Suspense, type ReactNode } from "react";
import { urlBerkas } from "@/components/admin/berkas";
import { KELAS_KARTU_KANAN, KELAS_KARTU_ROSE } from "@/components/admin/detail";
import { getDb } from "@/db";
import { bacaSemuaPengaturan } from "@/lib/admin/pengaturan";
import { batasUnggahSaatIni } from "@/lib/admin/unggah-admin";
import { pathPrivatValid } from "@/lib/berkas-privat";
import { batasKerasUnggah } from "@/lib/storage/batas";
import { tanggalJakarta } from "@/lib/domain/tanggal";
import { KepalaAdmin, PanelAdmin } from "../panel";
import { simpanPengaturanAksi } from "./actions";
import { FormBiaya, FormMasaBerlaku, FormPenandatangan, FormUnggahan } from "./form-pengaturan";
import { MemuatAdmin } from "@/components/admin/memuat";

export const metadata: Metadata = { title: "Pengaturan", robots: { index: false, follow: false } };

/** Kartu kolom kiri B4: putih, sudut kanan bawah membulat besar. */
function Kartu({ judul, deskripsi, children, rose = false, id }: { judul: string; deskripsi?: string; children: ReactNode; rose?: boolean; id: string }) {
  return (
    <section aria-labelledby={id} className={rose ? KELAS_KARTU_ROSE : KELAS_KARTU_KANAN}>
      <h2 id={id} className="text-[1.375rem] leading-tight font-semibold text-tinta">
        {judul}
      </h2>
      {deskripsi && <p className="mt-1.5 text-[0.9375rem] text-teks-sekunder">{deskripsi}</p>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

const KODE: Array<[string, string]> = [
  ["[TANGGAL]", "TTTTBBHH, zona Asia/Jakarta"],
  ["[URUTAN]", "Urutan hari itu, mulai 001"],
  ["[TAHUN]", "Empat digit"],
  ["[NOMOR]", "Urutan berjalan tanpa reset"],
  ["[KODE ACAK]", "10 huruf dan angka acak, sulit ditebak"],
];

/** Nilai format yang hanya ditampilkan (format nomor ditetapkan aturan produk, lihat docs/log/KEPUTUSAN.md). */
function NilaiFormat({ label, nilai, contoh }: { label: string; nilai: string; contoh?: string }) {
  return (
    <div>
      <p className="text-[0.8125rem] leading-snug font-semibold text-crimson">{label}</p>
      <p className="mt-1 border-b-2 border-crimson/80 px-0.5 py-2.5 font-mono text-[1.125rem] text-tinta">{nilai}</p>
      {contoh && <p className="mt-1.5 text-[0.8125rem] text-teks-sekunder">Contoh: {contoh}</p>}
    </div>
  );
}

async function Isi() {
  const [p, batasByte] = await Promise.all([bacaSemuaPengaturan(), batasUnggahSaatIni(getDb())]);
  const hariIni = tanggalJakarta(new Date());
  const ttdUrl = p.penandatangan_ttd && pathPrivatValid(p.penandatangan_ttd) ? urlBerkas(p.penandatangan_ttd) : null;
  return (
    <div className="mt-7 grid items-start gap-8 lg:grid-cols-[minmax(0,577px)_minmax(0,1fr)]">
      <div className="flex min-w-0 flex-col gap-8">
        <Kartu id="judul-biaya" judul="Biaya keanggotaan" deskripsi="Tampil di beranda, formulir, dan halaman pembayaran.">
          <FormBiaya
            aksi={simpanPengaturanAksi}
            awal={{ biaya: p.biaya_keanggotaan, bank: p.rekening_bank, nomor: p.rekening_nomor, pemilik: p.rekening_pemilik }}
          />
        </Kartu>
        <Kartu id="judul-masa" judul="Masa berlaku" deskripsi="Tanggal berakhir dihitung otomatis dan dicetak di kartu anggota. Anggota aktif sampai tanggal itu.">
          <FormMasaBerlaku aksi={simpanPengaturanAksi} awal={{ lama: p.lama_berlaku_bulan, ambang: p.ambang_segera_berakhir_hari }} hariIni={hariIni} />
        </Kartu>
        <Kartu id="judul-format" judul="Format nomor">
          <div className="flex flex-col gap-5">
            <NilaiFormat label="Nomor anggota" nilai="[TANGGAL][URUTAN]" contoh={`${hariIni.replaceAll("-", "")}001`} />
            <NilaiFormat label="Nomor sertifikat" nilai="SERT-[KODE ACAK]" contoh="SERT-7K2M9QXA4B" />
            <p className="text-[0.8125rem] text-teks-sekunder">Format nomor ditetapkan aturan keanggotaan dan tidak diubah dari halaman ini.</p>
          </div>
        </Kartu>
      </div>
      <div className="flex min-w-0 flex-col gap-8">
        <Kartu id="judul-ttd" judul="Penandatangan" deskripsi="Muncul di kartu, surat sambutan, dan sertifikat." rose>
          <FormPenandatangan
            aksi={simpanPengaturanAksi}
            awal={{ nama: p.penandatangan_nama, jabatan: p.penandatangan_jabatan }}
            ttdUrl={ttdUrl}
            batasByte={batasByte}
          />
        </Kartu>
        <Kartu id="judul-kode" judul="Kode yang bisa dipakai">
          <dl>
            {KODE.map(([kode, arti]) => (
              <div key={kode} className="grid grid-cols-[120px_minmax(0,1fr)] gap-4 border-t border-tinta/15 py-3">
                <dt className="font-mono text-[0.9375rem] text-teks-sekunder">{kode}</dt>
                <dd className="text-[1rem] font-medium text-tinta">{arti}</dd>
              </div>
            ))}
          </dl>
        </Kartu>
        <Kartu id="judul-unggahan" judul="Batas unggahan">
          <FormUnggahan aksi={simpanPengaturanAksi} awal={p.batas_upload_mb} maksMb={Math.floor(batasKerasUnggah() / 1024 / 1024)} />
        </Kartu>
      </div>
    </div>
  );
}

/** Pengaturan (B4): hanya superadmin (dicek di server lewat PanelAdmin dan di setiap aksi). */
export default function HalamanPengaturan() {
  return (
    <Suspense fallback={<MemuatAdmin />}>
      <PanelAdmin
        aktif="pengaturan"
        perlu="superadmin"
        isi={() => (
          <>
            <KepalaAdmin
              eyebrow="Pengaturan"
              judul="Biaya, masa berlaku, dan nomor"
              kanan={<span className="inline-flex min-h-8 items-center rounded-full bg-tinta px-3.5 text-[0.8125rem] font-semibold text-putih">Hanya superadmin</span>}
            />
            <Isi />
          </>
        )}
      />
    </Suspense>
  );
}

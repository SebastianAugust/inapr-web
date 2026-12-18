import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PilStatus, RemahRoti } from "@/components/admin";
import { PratinjauBukti } from "@/components/admin/berkas";
import { BarisData, KELAS_KARTU_B2, KELAS_KARTU_KANAN, KELAS_KARTU_ROSE, KepalaDetail, Pemberitahuan, waktuLengkap } from "@/components/admin/detail";
import { idDariParam, JENIS_PEMBAYARAN_TAMPIL, nomorInvoice, STATUS_PEMBAYARAN_TAMPIL } from "@/lib/admin/aturan";
import { aturanKeanggotaan, detailPembayaran } from "@/lib/admin/data";
import { hitungPerpanjangan } from "@/lib/domain/keanggotaan";
import { formatRupiah, formatTanggalKalender } from "@/lib/publik/format";
import { satu, type SearchParams } from "@/lib/publik/parameter";
import { PanelAdmin } from "../../panel";
import { FormKeputusanBayar } from "./form-keputusan-bayar";
import { MemuatAdmin } from "@/components/admin/memuat";

/**
 * Server action di halaman ini membuat PDF (kartu, surat sambutan, atau sertifikat) dan mengirim email berlampiran;
 * di hosting serverless batas waktu action mengikuti halaman.
 */
export const maxDuration = 30;

export const metadata: Metadata = { title: "Periksa pembayaran", robots: { index: false, follow: false } };

function HasilAksi({ hasil, emailGagal }: { hasil?: string; emailGagal: boolean }) {
  if (hasil !== "diterima" && hasil !== "ditolak") return null;
  const teks =
    hasil === "diterima"
      ? emailGagal
        ? "Pembayaran diterima dan masa berlaku diperpanjang, tetapi email ke anggota gagal dikirim. Periksa pengaturan email lalu beri tahu anggota."
        : "Pembayaran diterima. Masa berlaku anggota sudah diperpanjang dan kartu baru dikirim ke emailnya."
      : emailGagal
        ? "Pembayaran ditolak, tetapi email berisi alasan gagal dikirim. Periksa pengaturan email lalu beri tahu anggota."
        : "Pembayaran ditolak. Masa berlaku anggota tidak berubah; alasan sudah dikirim ke emailnya.";
  return <Pemberitahuan nada={emailGagal ? "peringatan" : "sukses"}>{teks}</Pemberitahuan>;
}

async function Isi({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  const id = idDariParam((await params).id);
  if (id === null) notFound();
  const [b, sp, aturan] = await Promise.all([detailPembayaran(id), searchParams, aturanKeanggotaan()]);
  if (!b) notFound();
  const nomor = nomorInvoice(b.id);
  const menunggu = b.status === "menunggu";
  const perpanjang = b.jenis === "perpanjang";
  const berlakuBaru = perpanjang && menunggu && b.statusAnggota === "disetujui" ? hitungPerpanjangan(b.berlakuSampai, new Date(), aturan.lamaBerlakuBulan) : null;
  const hasil = satu(sp, "hasil");

  return (
    <>
      <RemahRoti item={[{ label: "Invoice", href: "/admin/invoice" }, { label: nomor }]} />
      <KepalaDetail eyebrow="Periksa pembayaran" judul={nomor} kanan={<PilStatus status={STATUS_PEMBAYARAN_TAMPIL[b.status]} />} />
      <HasilAksi hasil={hasil} emailGagal={satu(sp, "email") === "gagal"} />

      <div className="mt-7 grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_488px]">
        <section aria-label="Data pembayaran" className={KELAS_KARTU_B2}>
          <p className="text-[1.25rem] font-semibold break-words">{b.nama}</p>
          <p className="pb-4 text-[0.9375rem] text-teks-sekunder">
            {JENIS_PEMBAYARAN_TAMPIL[b.jenis]} · dikirim {waktuLengkap(b.dibuatPada)}
          </p>
          <dl>
            <BarisData label="Jumlah">{formatRupiah(b.jumlah)}</BarisData>
            <BarisData label="Email">{b.email}</BarisData>
            <BarisData label="Asal institusi">{b.institusi}</BarisData>
            <BarisData label="Nomor anggota">
              {b.nomorAnggota ? (
                <Link href={`/admin/anggota/${b.anggotaId}`} className="font-mono text-crimson underline-offset-4 hover:underline">
                  {b.nomorAnggota}
                </Link>
              ) : (
                "Belum terbit"
              )}
            </BarisData>
            {perpanjang && <BarisData label="Berlaku sampai">{b.berlakuSampai ? formatTanggalKalender(b.berlakuSampai) : "-"}</BarisData>}
            {b.diperiksaPada && (
              <BarisData label="Diperiksa">
                {waktuLengkap(b.diperiksaPada)}
                {b.diperiksaOleh ? ` oleh ${b.diperiksaOleh}` : ""}
              </BarisData>
            )}
            {b.catatan && <BarisData label="Catatan">{b.catatan}</BarisData>}
          </dl>
        </section>

        <div className="flex flex-col gap-8">
          <section aria-labelledby="judul-bukti" className={KELAS_KARTU_KANAN}>
            <h2 id="judul-bukti" className="mb-5 text-[1.5rem] font-semibold">
              Bukti pembayaran
            </h2>
            <PratinjauBukti bukti={b.bukti} judul={`Bukti pembayaran ${nomor}`} />
            <p className="mt-4 rounded-[14px] bg-peringatan-latar px-4 py-3 text-[0.9375rem] text-peringatan-teks">
              Cocokkan nominal {formatRupiah(b.jumlah)} dan nama pengirim dengan mutasi rekening.
            </p>
          </section>

          {menunggu && (
            <section aria-labelledby="judul-keputusan" className={KELAS_KARTU_ROSE}>
              <h2 id="judul-keputusan" className="text-[1.5rem] font-semibold">
                Keputusan
              </h2>
              {perpanjang ? (
                <>
                  <p className="mt-2 text-[0.9375rem] text-teks-sekunder">Berlaku sampai setelah diterima</p>
                  <p className="mt-1 text-[1.75rem] leading-tight font-semibold">{berlakuBaru ? formatTanggalKalender(berlakuBaru) : "-"}</p>
                  <FormKeputusanBayar id={b.id} />
                </>
              ) : (
                <p className="mt-3 text-[1.0625rem]">
                  Pembayaran pendaftaran baru diputuskan bersama pendaftarannya.{" "}
                  <Link href={`/admin/pendaftaran/${b.anggotaId}`} className="font-semibold text-crimson underline underline-offset-4">
                    Periksa pendaftaran
                  </Link>
                </p>
              )}
            </section>
          )}
        </div>
      </div>
    </>
  );
}

/** Periksa satu pembayaran (B9 "Lihat bukti"). */
export default function HalamanPeriksaPembayaran({ params, searchParams }: PageProps<"/admin/invoice/[id]">) {
  return (
    <Suspense fallback={<MemuatAdmin />}>
      <PanelAdmin aktif="invoice" isi={() => <Isi params={params} searchParams={searchParams} />} />
    </Suspense>
  );
}

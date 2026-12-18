import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PilStatus, RemahRoti } from "@/components/admin";
import { BarisData, KELAS_KARTU_B2, KELAS_KARTU_KANAN, KELAS_KARTU_ROSE, KepalaDetail, Pemberitahuan, waktuLengkap } from "@/components/admin/detail";
import { FotoDaun, PratinjauBukti } from "@/components/admin/berkas";
import { getDb } from "@/db";
import { idDariParam, STATUS_PENDAFTARAN_TAMPIL } from "@/lib/admin/aturan";
import { detailPendaftaran } from "@/lib/admin/data";
import { pratinjauNomorAnggota } from "@/lib/admin/keputusan";
import { formatRupiah, formatTanggalKalender } from "@/lib/publik/format";
import { satu, type SearchParams } from "@/lib/publik/parameter";
import { PanelAdmin } from "../../panel";
import { FormKeputusan } from "./form-keputusan";
import { MemuatAdmin } from "@/components/admin/memuat";

/**
 * Server action di halaman ini membuat PDF (kartu, surat sambutan, atau sertifikat) dan mengirim email berlampiran;
 * di hosting serverless batas waktu action mengikuti halaman.
 */
export const maxDuration = 30;

export const metadata: Metadata = { title: "Periksa pendaftaran", robots: { index: false, follow: false } };

function HasilAksi({ hasil, emailGagal }: { hasil?: string; emailGagal: boolean }) {
  if (hasil !== "disetujui" && hasil !== "ditolak") return null;
  const teks =
    hasil === "disetujui"
      ? emailGagal
        ? "Pendaftaran disetujui, tetapi email sambutan gagal dikirim. Periksa pengaturan email lalu beri tahu anggota."
        : "Pendaftaran disetujui. Email sambutan sudah dikirim."
      : emailGagal
        ? "Pendaftaran ditolak, tetapi email penolakan gagal dikirim. Periksa pengaturan email lalu beri tahu pendaftar."
        : "Pendaftaran ditolak. Email berisi alasan sudah dikirim ke pendaftar.";
  return <Pemberitahuan nada={emailGagal ? "peringatan" : "sukses"}>{teks}</Pemberitahuan>;
}

async function Isi({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  const id = idDariParam((await params).id);
  if (id === null) notFound();
  const [d, sp] = await Promise.all([detailPendaftaran(id), searchParams]);
  if (!d) notFound();
  const menunggu = d.status === "menunggu";
  const nomorBerikut = menunggu ? await pratinjauNomorAnggota(getDb()) : null;
  const jumlah = d.pembayaran?.jumlah;

  return (
    <>
      <RemahRoti item={[{ label: "Pendaftaran", href: "/admin/pendaftaran" }, { label: d.nama }]} />
      <KepalaDetail eyebrow="Periksa pendaftaran" judul={d.nama} kanan={<PilStatus status={STATUS_PENDAFTARAN_TAMPIL[d.status]} />} />
      <HasilAksi hasil={satu(sp, "hasil")} emailGagal={satu(sp, "email") === "gagal"} />

      <div className="mt-7 grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_488px]">
        <section aria-label="Data pendaftar" className={KELAS_KARTU_B2}>
          <div className="flex items-center gap-5 pb-4">
            <FotoDaun foto={d.foto} nama={d.nama} />
            <div className="min-w-0">
              <p className="text-[1.25rem] font-semibold break-words">{d.institusi}</p>
              <p className="text-[0.9375rem] text-teks-sekunder">Dikirim {waktuLengkap(d.dikirim)}</p>
            </div>
          </div>
          <dl>
            <BarisData label="Email">{d.email}</BarisData>
            <BarisData label="No. HP">{d.telepon}</BarisData>
            <BarisData label="Asal institusi">{d.institusi}</BarisData>
            <BarisData label="Area riset">{d.areaRiset.join(", ") || "-"}</BarisData>
            <BarisData label="Profil singkat">{d.profilSingkat || "-"}</BarisData>
            <BarisData label="Tampil di direktori">{d.tampilDiDirektori ? "Ya" : "Tidak"}</BarisData>
            <BarisData label="Biaya saat daftar">{jumlah === undefined ? "-" : formatRupiah(jumlah)}</BarisData>
          </dl>
        </section>

        <div className="flex flex-col gap-8">
          <section aria-labelledby="judul-bukti" className={KELAS_KARTU_KANAN}>
            <h2 id="judul-bukti" className="mb-5 text-[1.5rem] font-semibold">
              Bukti pembayaran
            </h2>
            <PratinjauBukti bukti={d.pembayaran?.bukti ?? null} judul={`Bukti pembayaran ${d.nama}`} />
            {jumlah !== undefined && (
              <p className="mt-4 rounded-[14px] bg-peringatan-latar px-4 py-3 text-[0.9375rem] text-peringatan-teks">
                Cocokkan nominal {formatRupiah(jumlah)} dan nama pengirim dengan mutasi rekening.
              </p>
            )}
          </section>

          <section aria-labelledby="judul-keputusan" className={KELAS_KARTU_ROSE}>
            <h2 id="judul-keputusan" className="text-[1.5rem] font-semibold">
              Keputusan
            </h2>
            {menunggu ? (
              <>
                <p className="mt-2 text-[0.9375rem] text-teks-sekunder">Nomor anggota yang akan terbit</p>
                <p className="mt-1 font-mono text-[2.25rem] leading-tight tracking-[0.02em]">{nomorBerikut ?? "Kuota nomor hari ini habis"}</p>
                <FormKeputusan id={d.id} />
              </>
            ) : d.status === "disetujui" ? (
              <dl className="mt-3">
                <BarisData label="Nomor anggota">
                  <span className="font-mono">{d.nomorAnggota}</span>
                </BarisData>
                <BarisData label="Berlaku sampai">{d.berlakuSampai ? formatTanggalKalender(d.berlakuSampai) : "-"}</BarisData>
                <BarisData label="Disetujui">
                  {d.disetujuiPada ? waktuLengkap(d.disetujuiPada) : "-"}
                  {d.disetujuiOleh ? ` oleh ${d.disetujuiOleh}` : ""}
                </BarisData>
                <div className="border-t border-tinta/15 pt-4">
                  <Link href={`/admin/anggota/${d.id}`} className="font-semibold text-crimson underline-offset-4 hover:underline">
                    Lihat data anggota
                  </Link>
                </div>
              </dl>
            ) : (
              <dl className="mt-3">
                <BarisData label="Alasan penolakan">{d.alasanPenolakan || "-"}</BarisData>
              </dl>
            )}
          </section>
        </div>
      </div>
    </>
  );
}

/** Periksa pendaftaran (B2). */
export default function HalamanPeriksaPendaftaran({ params, searchParams }: PageProps<"/admin/pendaftaran/[id]">) {
  return (
    <Suspense fallback={<MemuatAdmin />}>
      <PanelAdmin aktif="pendaftaran" isi={() => <Isi params={params} searchParams={searchParams} />} />
    </Suspense>
  );
}

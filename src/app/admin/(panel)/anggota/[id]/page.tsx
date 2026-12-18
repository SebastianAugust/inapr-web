import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { PilStatus, RemahRoti } from "@/components/admin";
import { FotoDaun } from "@/components/admin/berkas";
import { BarisData, KELAS_KARTU_B2, KELAS_KARTU_KANAN, KELAS_KARTU_ROSE, KepalaDetail, Pemberitahuan, waktuLengkap } from "@/components/admin/detail";
import { idDariParam, JENIS_PEMBAYARAN_TAMPIL, nomorInvoice, STATUS_ANGGOTA_TAMPIL, STATUS_PEMBAYARAN_TAMPIL } from "@/lib/admin/aturan";
import { detailAnggota } from "@/lib/admin/data";
import { formatRupiah, formatTanggalKalender, formatTglBulan } from "@/lib/publik/format";
import { satu, type SearchParams } from "@/lib/publik/parameter";
import { PanelAdmin } from "../../panel";
import { simpanAnggota } from "../actions";
import { FormAnggota } from "../form-anggota";
import { MemuatAdmin } from "@/components/admin/memuat";

/**
 * Server action di halaman ini membuat PDF (kartu, surat sambutan, atau sertifikat) dan mengirim email berlampiran;
 * di hosting serverless batas waktu action mengikuti halaman.
 */
export const maxDuration = 30;

export const metadata: Metadata = { title: "Detail anggota", robots: { index: false, follow: false } };

async function Isi({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  const id = idDariParam((await params).id);
  if (id === null) notFound();
  const [a, sp] = await Promise.all([detailAnggota(id), searchParams]);
  if (!a) notFound();
  const ditambah = satu(sp, "hasil") === "ditambah";
  const emailGagal = satu(sp, "email") === "gagal";

  return (
    <>
      <RemahRoti item={[{ label: "Anggota", href: "/admin/anggota" }, { label: a.nama }]} />
      <KepalaDetail eyebrow="Detail anggota" judul={a.nama} kanan={a.status ? <PilStatus status={STATUS_ANGGOTA_TAMPIL[a.status]} /> : undefined} />
      {ditambah && (
        <Pemberitahuan nada={emailGagal ? "peringatan" : "sukses"}>
          {emailGagal
            ? "Anggota ditambahkan, tetapi email sambutan gagal dikirim. Periksa pengaturan email lalu beri tahu anggota."
            : "Anggota ditambahkan. Email sambutan sudah dikirim."}
        </Pemberitahuan>
      )}

      <div className="mt-7 grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_488px]">
        <div className="flex flex-col gap-8">
          <section aria-label="Data anggota" className={KELAS_KARTU_B2}>
            <div className="flex items-center gap-5 pb-4">
              <FotoDaun foto={a.foto} nama={a.nama} />
              <div className="min-w-0">
                <p className="font-mono text-[1.5rem] tracking-[0.02em]">{a.nomorAnggota}</p>
                <p className="text-[0.9375rem] text-teks-sekunder">
                  Anggota sejak {a.disetujuiPada ? waktuLengkap(a.disetujuiPada) : "-"}
                  {a.disetujuiOleh ? `, disetujui oleh ${a.disetujuiOleh}` : ""}
                </p>
              </div>
            </div>
            <dl>
              <BarisData label="Email">{a.email}</BarisData>
              <BarisData label="No. HP">{a.telepon}</BarisData>
              <BarisData label="Asal institusi">{a.institusi}</BarisData>
              <BarisData label="Area riset">{a.areaRiset.join(", ") || "-"}</BarisData>
              <BarisData label="Profil singkat">{a.profilSingkat || "-"}</BarisData>
              <BarisData label="Tampil di direktori">{a.tampilDiDirektori ? "Ya" : "Tidak"}</BarisData>
              <BarisData label="Berlaku sampai">{a.berlakuSampai ? formatTanggalKalender(a.berlakuSampai) : "-"}</BarisData>
            </dl>
          </section>

          <section aria-labelledby="judul-riwayat" className={KELAS_KARTU_KANAN}>
            <h2 id="judul-riwayat" className="text-[1.5rem] font-semibold">
              Riwayat pembayaran
            </h2>
            {a.riwayat.length === 0 ? (
              <p className="mt-3 text-teks-sekunder">Belum ada pembayaran.</p>
            ) : (
              <ul className="mt-3">
                {a.riwayat.map((r) => (
                  <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-tinta/15 py-3.5">
                    <div>
                      <Link href={`/admin/invoice/${r.id}`} className="sentuh font-mono text-[0.9375rem] text-crimson underline-offset-4 hover:underline">
                        {nomorInvoice(r.id)}
                      </Link>
                      <p className="text-[0.9375rem] text-teks-sekunder">
                        {JENIS_PEMBAYARAN_TAMPIL[r.jenis]} · {formatTglBulan(r.dibuatPada)}
                      </p>
                    </div>
                    <div className="flex items-center gap-4">
                      <span className="font-semibold">{formatRupiah(r.jumlah)}</span>
                      <PilStatus status={STATUS_PEMBAYARAN_TAMPIL[r.status]} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>

        <section aria-labelledby="judul-ubah" className={KELAS_KARTU_ROSE}>
          <h2 id="judul-ubah" className="mb-6 text-[1.5rem] font-semibold">
            Ubah data
          </h2>
          <FormAnggota
            aksi={simpanAnggota}
            id={a.id}
            labelKirim="Simpan perubahan"
            awal={{
              nama: a.nama,
              email: a.email,
              institusi: a.institusi,
              telepon: a.telepon,
              areaRiset: a.areaRiset,
              profilSingkat: a.profilSingkat ?? "",
              tampilDiDirektori: a.tampilDiDirektori,
            }}
          />
          <p className="mt-5 text-[0.875rem] text-teks-sekunder">
            Nomor anggota dan masa berlaku dihitung otomatis dan tidak bisa diubah di sini.
          </p>
        </section>
      </div>
    </>
  );
}

/** Detail dan ubah data anggota (B5). */
export default function HalamanDetailAnggota({ params, searchParams }: PageProps<"/admin/anggota/[id]">) {
  return (
    <Suspense fallback={<MemuatAdmin />}>
      <PanelAdmin aktif="anggota" isi={() => <Isi params={params} searchParams={searchParams} />} />
    </Suspense>
  );
}

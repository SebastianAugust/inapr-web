import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PilStatus, WARNA_AKSEN } from "@/components/admin";
import { KELAS_KARTU_KANAN, Pemberitahuan } from "@/components/admin/detail";
import { KartuFormulir, TataLetakKelola } from "@/components/admin/konten";
import { KELAS_TOMBOL_CRIMSON } from "@/components/admin/kelas";
import { Pil } from "@/components/ui/pil";
import { idDariParam } from "@/lib/admin/aturan";
import { daftarPengguna, penggunaUntukDiubah, type BarisPengguna } from "@/lib/admin/pengguna";
import { LABEL_PERAN, STATUS_PENGGUNA_TAMPIL, statusPengguna, teksTerakhirMasuk, type StatusPengguna } from "@/lib/admin/pengguna-aturan";
import type { AdminMasuk } from "@/lib/auth/penjaga";
import { cn } from "@/lib/cn";
import { satu, type SearchParams } from "@/lib/publik/parameter";
import { KepalaAdmin, PanelAdmin } from "../panel";
import { kirimUlangAksi, ubahPenggunaAksi, undangAksi } from "./actions";
import { FormUbahPengguna, FormUndang } from "./form-pengguna";
import { MemuatAdmin } from "@/components/admin/memuat";

export const metadata: Metadata = { title: "Pengguna", robots: { index: false, follow: false } };

const AKSEN: Record<StatusPengguna, "sukses" | "peringatan" | "netral"> = {
  superadmin: "sukses",
  pengurus: "sukses",
  diundang: "peringatan",
  nonaktif: "netral",
};

const PESAN_HASIL: Record<string, { nada: "sukses" | "peringatan"; teks: string }> = {
  diundang: { nada: "sukses", teks: "Undangan terkirim. Tautan untuk membuat kata sandi berlaku 3 hari." },
  terkirim: { nada: "sukses", teks: "Undangan baru terkirim. Tautan sebelumnya tidak berlaku lagi." },
  diubah: { nada: "sukses", teks: "Perubahan tersimpan." },
  "gagal-kirim": { nada: "peringatan", teks: "Undangan tidak bisa dikirim ulang. Muat ulang halaman lalu coba lagi." },
};

/** Satu baris B11: nama dan email, peran/status, masuk terakhir, aksi "Ubah" atau "Kirim ulang". */
function BarisPengurus({ p, aktif, sekarang }: { p: BarisPengguna; aktif: boolean; sekarang: Date }) {
  const st = statusPengguna(p);
  return (
    <li
      className={cn(
        "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 rounded-[14px] border-l-[6px] py-3.5 pr-5 pl-[22px] text-tinta shadow-[5px_6px_0_0_rgb(74_15_32_/_0.12)] sm:min-h-[73px] sm:grid-cols-[minmax(0,1fr)_112px_112px_100px]",
        aktif ? "bg-rose-muda" : "bg-putih",
        WARNA_AKSEN[AKSEN[st]],
      )}
    >
      <div className="min-w-0">
        <p className="truncate text-[1.0625rem] font-semibold">{p.nama}</p>
        <p className="truncate text-[0.9375rem] text-teks-sekunder">{p.email}</p>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.875rem] text-teks-sekunder sm:hidden">
          <PilStatus status={STATUS_PENGGUNA_TAMPIL[st]} />
          {teksTerakhirMasuk(p.terakhirMasuk, sekarang)}
        </p>
      </div>
      <div className="hidden sm:block">
        <PilStatus status={STATUS_PENGGUNA_TAMPIL[st]} />
      </div>
      <p className="hidden text-[0.9375rem] text-teks-sekunder sm:block">{teksTerakhirMasuk(p.terakhirMasuk, sekarang)}</p>
      <div className="text-right">
        {st === "diundang" ? (
          <form action={kirimUlangAksi}>
            <input type="hidden" name="id" value={p.id} />
            <button
              type="submit"
              aria-label={`Kirim ulang undangan untuk ${p.nama}`}
              className="inline-flex min-h-11 items-center text-[1.0625rem] font-semibold whitespace-nowrap text-crimson hover:text-crimson-tua"
            >
              Kirim ulang
            </button>
          </form>
        ) : (
          <Link
            href={`/admin/pengguna?ubah=${p.id}`}
            scroll={false}
            aria-label={`Ubah ${p.nama}`}
            aria-current={aktif ? "true" : undefined}
            className="inline-flex min-h-11 items-center text-[1.0625rem] font-semibold text-crimson hover:text-crimson-tua"
          >
            Ubah
          </Link>
        )}
      </div>
    </li>
  );
}

/** Penjelasan peran (B11, disesuaikan dengan spek: superadmin = pengurus + Pengaturan dan Pengguna). */
function KartuPeran() {
  return (
    <section aria-labelledby="judul-peran" className={KELAS_KARTU_KANAN}>
      <h2 id="judul-peran" className="text-[1.5rem] leading-tight font-semibold text-tinta">
        Peran
      </h2>
      <div className="mt-4 border-t border-tinta/15 pt-4">
        <Pil nada="sukses">Pengurus</Pil>
        <p className="mt-2.5 text-[0.9375rem] text-tinta-lembut">
          Memeriksa pendaftaran, mengelola anggota, kegiatan, berita, publikasi, invoice, kehadiran, dan sertifikat, serta melihat audit log.
        </p>
      </div>
      <div className="mt-4 border-t border-tinta/15 pt-4">
        <span className="inline-flex items-center rounded-full bg-tinta px-3 py-1 text-[0.8125rem] font-semibold text-putih">Superadmin</span>
        <p className="mt-2.5 text-[0.9375rem] text-tinta-lembut">Semua yang bisa dilakukan pengurus, ditambah pengaturan dan pengguna.</p>
      </div>
    </section>
  );
}

async function Isi({ searchParams, admin }: { searchParams: Promise<SearchParams>; admin: AdminMasuk }) {
  const sp = await searchParams;
  const ubahId = idDariParam(satu(sp, "ubah") ?? "");
  const undang = satu(sp, "undang") === "1";
  const hasil = satu(sp, "hasil");
  const emailGagal = satu(sp, "email") === "gagal";
  const [semua, ubah] = await Promise.all([daftarPengguna(), ubahId ? penggunaUntukDiubah(ubahId) : null]);
  const sekarang = new Date();
  const pesan = hasil ? PESAN_HASIL[hasil] : undefined;

  return (
    <>
      {pesan && <Pemberitahuan nada={pesan.nada}>{pesan.teks}</Pemberitahuan>}
      {emailGagal && <Pemberitahuan nada="peringatan">Email undangan gagal dikirim. Tekan &quot;Kirim ulang&quot; untuk mencoba lagi.</Pemberitahuan>}
      <TataLetakKelola
        daftar={
          <ul className="flex flex-col gap-3" aria-label="Daftar pengurus">
            {semua.map((p) => (
              <BarisPengurus key={p.id} p={p} aktif={p.id === ubah?.id} sekarang={sekarang} />
            ))}
          </ul>
        }
        samping={
          <>
            {undang && (
              <KartuFormulir id="judul-undang" eyebrow="Undang pengurus" judul="Pengurus baru">
                <FormUndang aksi={undangAksi} />
              </KartuFormulir>
            )}
            {!undang && ubah && (
              <KartuFormulir id="judul-ubah-pengurus" eyebrow={`Ubah ${LABEL_PERAN[ubah.peran].toLowerCase()}`} judul={ubah.nama}>
                <p className="-mt-2 mb-5 text-[0.9375rem] break-words text-teks-sekunder">{ubah.email}</p>
                <FormUbahPengguna key={ubah.id} aksi={ubahPenggunaAksi} id={ubah.id} peran={ubah.peran} aktif={ubah.aktif} diriSendiri={ubah.id === admin.id} />
              </KartuFormulir>
            )}
            <KartuPeran />
          </>
        }
      />
    </>
  );
}

/** Pengurus dan peran (B11): hanya superadmin (dicek di server lewat PanelAdmin dan di setiap aksi). */
export default function HalamanPengguna({ searchParams }: PageProps<"/admin/pengguna">) {
  return (
    <Suspense fallback={<MemuatAdmin />}>
      <PanelAdmin
        aktif="pengguna"
        perlu="superadmin"
        isi={(admin) => (
          <>
            <KepalaAdmin
              eyebrow="Pengguna"
              judul="Pengurus dan peran"
              kanan={
                <Link href="/admin/pengguna?undang=1" scroll={false} className={KELAS_TOMBOL_CRIMSON}>
                  Undang pengurus
                </Link>
              }
            />
            <Isi searchParams={searchParams} admin={admin} />
          </>
        )}
      />
    </Suspense>
  );
}

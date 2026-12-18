import type { Metadata } from "next";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { PratinjauKartu } from "@/components/anggota";
import { AnggotaShell } from "@/components/layout";
import { JudulKeping, Memuat } from "@/components/publik";
import { PuzzleStack } from "@/components/puzzle";
import { Pil } from "@/components/ui/pil";
import { kelasTombol, TombolTautan } from "@/components/ui/tombol";
import { getDb } from "@/db";
import { ringkasanAkun, riwayatWebinar, type BarisWebinar, type RingkasanAkun } from "@/lib/anggota/layanan";
import { wajibAnggota } from "@/lib/auth/penjaga";
import { LABEL_STATUS_ANGGOTA } from "@/lib/domain/keanggotaan";
import { namaSapaan, periodeBiaya } from "@/lib/pendaftaran/teks";
import { formatRupiah, formatTanggal, formatTanggalKalender } from "@/lib/publik/format";
import { keluarAnggota } from "../masuk/actions";
import { FormProfil } from "./form-profil";

export const metadata: Metadata = {
  title: "Halaman anggota",
  robots: { index: false },
};

async function Sapaan() {
  const a = await wajibAnggota();
  return <>Halo, {namaSapaan(a.nama)}.</>;
}

async function Keterangan() {
  const a = await wajibAnggota();
  return (
    <form action={keluarAnggota} className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-teks-terang">
      {a.disetujuiPada && <span>Anggota sejak {formatTanggal(a.disetujuiPada)}.</span>}
      <button type="submit" className="sentuh font-semibold underline decoration-2 underline-offset-[6px] hover:text-rose-muda">
        Keluar
      </button>
    </form>
  );
}

const KOTAK = "mt-5 rounded-[14px] px-4 py-3 text-[0.9375rem] leading-relaxed";

/** Kotak keterangan masa berlaku di kartu Status (H2: kuning "Masa berlaku tinggal [N] hari ..."). */
function CatatanStatus({ r }: { r: RingkasanAkun }) {
  const biaya = `${formatRupiah(r.biaya)} ${periodeBiaya(r.lamaBerlakuBulan)}`;
  if (!r.perpanjangan.boleh && r.perpanjangan.alasan === "sedang-diperiksa") {
    return <p className={`${KOTAK} bg-sukses-latar text-sukses-tua`}>Bukti perpanjanganmu sedang diperiksa pengurus. Hasilnya dikirim ke emailmu.</p>;
  }
  if (r.status === "kedaluwarsa") {
    return <p className={`${KOTAK} bg-bahaya-latar text-bahaya-tua`}>Masa berlaku sudah berakhir. Perpanjang {biaya} supaya kartu dan sertifikatmu kembali berlaku.</p>;
  }
  if (r.status === "segera_berakhir") {
    const sisa = r.sisaHari === 0 ? "Hari ini hari terakhir masa berlakumu." : `Masa berlaku tinggal ${r.sisaHari} hari.`;
    return (
      <p className={`${KOTAK} bg-peringatan-latar text-peringatan-teks`}>
        {sisa} Perpanjang {biaya}.
      </p>
    );
  }
  return null;
}

function KartuStatus({ r, idJudul = "judul-status" }: { r: RingkasanAkun; idJudul?: string }) {
  return (
    <section aria-labelledby={idJudul}>
      <p className="eyebrow text-[0.75rem] text-crimson">Status</p>
      <p className="mt-2 flex flex-wrap items-baseline gap-x-4 gap-y-1">
        <span id={idJudul} className="text-[2.25rem] leading-none font-semibold tracking-[-0.02em] text-tinta">
          {LABEL_STATUS_ANGGOTA[r.status]}
        </span>
        <span className="font-mono text-[1.0625rem] text-tinta">No. {r.nomorAnggota}</span>
      </p>
      <p className="mt-3 text-[1.0625rem] text-tinta-lembut">
        Berlaku sampai <strong className="font-semibold text-tinta">{formatTanggalKalender(r.berlakuSampai)}</strong>.
      </p>
      <CatatanStatus r={r} />
      {r.perpanjangan.boleh && (
        <TombolTautan href="/akun/perpanjang" varian="outline" className="mt-5">
          Perpanjang keanggotaan
        </TombolTautan>
      )}
    </section>
  );
}

function KartuAnggota({ r }: { r: RingkasanAkun }) {
  return (
    <section aria-label="Kartu anggota">
      <p className="eyebrow text-[0.75rem] text-crimson">Kartu anggota</p>
      <PratinjauKartu
        className="mt-4"
        nama={r.nama}
        institusi={r.institusi}
        nomorAnggota={r.nomorAnggota}
        berlakuSampai={r.berlakuSampai}
        fotoSrc={r.adaFoto ? "/akun/foto" : null}
        penandatangan={r.penandatangan}
      />
      <div className="mt-5 flex flex-wrap gap-3">
        {/* Unduhan biasa (bukan navigasi klien): rute mengembalikan PDF. */}
        <a href="/akun/kartu" download className={kelasTombol()}>
          Unduh kartu (PDF)
        </a>
        <a href="/akun/surat" download className={kelasTombol({ varian: "outline" })}>
          Surat sambutan
        </a>
      </div>
    </section>
  );
}

function AksiWebinar({ w }: { w: BarisWebinar }) {
  if (w.kodeSertifikat) {
    return (
      // Nama aksesibel diawali teks yang terlihat (WCAG 2.5.3), lalu judul webinar untuk pembaca layar.
      <a href={`/akun/sertifikat/${w.kodeSertifikat}`} download className={kelasTombol({ ukuran: "kecil" })}>
        Unduh PDF<span className="sr-only"> sertifikat {w.judul}</span>
      </a>
    );
  }
  if (!w.hadir) return <Pil nada="peringatan">Kehadiran belum tercatat</Pil>;
  if (!w.sertifikatAktif) return <Pil nada="abu">Tanpa sertifikat</Pil>;
  return (
    <TombolTautan href="/sertifikat/klaim" varian="outline" ukuran="kecil">
      Klaim sertifikat
    </TombolTautan>
  );
}

function KartuSertifikat({ webinar, idJudul = "judul-sertifikat" }: { webinar: BarisWebinar[]; idJudul?: string }) {
  return (
    <section aria-labelledby={idJudul}>
      <JudulKeping eyebrow="Sertifikat saya" judul="Webinar yang kamu hadiri" id={idJudul} />
      {webinar.length === 0 ? (
        <p className="mt-5 border-t border-tinta/15 pt-5 text-[1rem] text-tinta-lembut">
          Belum ada webinar yang kamu ikuti. Lihat jadwal di halaman{" "}
          <Link href="/kegiatan" className="font-semibold text-crimson underline decoration-2 underline-offset-4">
            Kegiatan
          </Link>
          .
        </p>
      ) : (
        <ul className="mt-5">
          {webinar.map((w) => (
            <li key={w.pendaftarId} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-tinta/15 py-4">
              <div className="min-w-0">
                <p className="text-[1.125rem] leading-snug font-semibold break-words text-tinta">{w.judul}</p>
                <p className="text-[0.9375rem] text-teks-sekunder">{formatTanggal(w.tanggal)}</p>
              </div>
              <AksiWebinar w={w} />
            </li>
          ))}
        </ul>
      )}
      <p className="mt-5 text-[0.875rem] text-teks-sekunder">
        Sertifikat bisa diverifikasi publik lewat kode di dokumen.{" "}
        <Link href="/sertifikat" className="font-semibold text-crimson underline decoration-2 underline-offset-4">
          Cara verifikasi
        </Link>
      </p>
    </section>
  );
}

const SUDUT = ["kiri-atas", "kanan-atas", "kanan-bawah"] as const;

async function IsiAkun() {
  const a = await wajibAnggota();
  const db = getDb();
  const [r, webinar] = await Promise.all([ringkasanAkun(db, a.id), riwayatWebinar(db, { anggotaId: a.id, email: a.email })]);
  if (!r) {
    return <p className="max-w-[640px] text-[1.0625rem] text-teks-terang">Data keanggotaanmu belum lengkap. Hubungi sekretariat INAPR.</p>;
  }
  const kelasIsi = (i: number) => (i === 0 ? "lg:px-[38px]! lg:py-[34px]!" : "lg:px-[38px]! lg:pb-[34px]!");
  const keping = (isi: ReactNode[]) =>
    isi.map((x, i) => ({ kunci: String(i), isi: x, warna: ((i % 4) + 1) as 1 | 2 | 3 | 4, sudut: SUDUT[i % 3], kelasIsi: kelasIsi(i) }));
  const profil = <FormProfil awal={{ nama: r.nama, institusi: r.institusi, telepon: r.telepon, email: r.email, tampilDiDirektori: r.tampilDiDirektori }} />;
  return (
    <div className="grid items-start gap-x-[60px] gap-y-[14px] lg:grid-cols-[minmax(0,682fr)_minmax(0,602fr)] lg:gap-y-10">
      {/* Mobile (K2): Status, Kartu, Sertifikat dalam satu tumpukan. Keping tanpa isian formulir, jadi aman diduplikasi. */}
      <div className="lg:hidden">
        <PuzzleStack
          posisiTonjolan="bergantian"
          aria-label="Status, kartu, dan sertifikat"
          keping={keping([<KartuStatus key="st" r={r} idJudul="judul-status-m" />, <KartuAnggota key="k" r={r} />, <KartuSertifikat key="s" webinar={webinar} idJudul="judul-sertifikat-m" />])}
        />
      </div>
      {/* Desktop (H2): kiri Kartu + Sertifikat. */}
      <div className="max-lg:hidden">
        <PuzzleStack posisiTonjolan="kiri" aria-label="Kartu dan sertifikat" keping={keping([<KartuAnggota key="k" r={r} />, <KartuSertifikat key="s" webinar={webinar} />])} />
      </div>
      {/* Kanan: Status (khusus desktop) + Profil. Formulir profil hanya dirender sekali. */}
      <PuzzleStack
        posisiTonjolan="kiri"
        aria-label="Status dan profil"
        keping={[
          { kunci: "st", isi: <KartuStatus r={r} />, warna: 1, sudut: "kiri-atas", kelasIsi: kelasIsi(0), kelas: "max-lg:hidden" },
          { kunci: "p", isi: profil, warna: 2, sudut: "kanan-atas", kelasIsi: kelasIsi(1), lubangDariLg: true },
        ]}
      />
    </div>
  );
}

/** Halaman anggota (H2). Setiap bagian memanggil wajibAnggota() sendiri; semua data milik anggota yang masuk. */
export default function HalamanAkun() {
  return (
    <AnggotaShell
      judul={
        <Suspense fallback="Halo.">
          <Sapaan />
        </Suspense>
      }
      keterangan={
        <Suspense>
          <Keterangan />
        </Suspense>
      }
    >
      <Suspense fallback={<Memuat tinggi="h-[520px]" />}>
        <IsiAkun />
      </Suspense>
    </AnggotaShell>
  );
}

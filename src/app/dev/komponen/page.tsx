import { hanyaDev } from "../hanya-dev";
import Link from "next/link";
import type { ReactNode } from "react";
import { PetaPuzzle, SOROTAN_LANGKAH } from "@/components/peta";
import { PuzzlePiece, PuzzleStack, type PosisiTonjolan } from "@/components/puzzle";
import { Starfield } from "@/components/starfield";
import { GrupPilihan, Input, KotakCentang, Radio, Select, Textarea } from "@/components/ui/field";
import { DaftarLangkah, IndikatorLangkah } from "@/components/ui/indikator-langkah";
import { Kartu } from "@/components/ui/kartu";
import { Pagination } from "@/components/ui/pagination";
import { Pil } from "@/components/ui/pil";
import { Tabel } from "@/components/ui/tabel";
import { Tombol, TombolTautan, type VarianTombol } from "@/components/ui/tombol";
import { TumpukanN8 } from "./contoh-n8";
import { DemoDialogToast, DemoUnggah } from "./demo-klien";

function Bagian({ id, judul, gelap, children }: { id: string; judul: string; gelap?: boolean; children: ReactNode }) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-judul`}
      className={gelap ? "relative isolate bg-[image:var(--latar-publik)] text-teks-terang" : "bg-kertas text-tinta"}
    >
      {gelap && <Starfield className="-z-10" />}
      <div className="wadah py-14">
        <h2 id={`${id}-judul`} className="eyebrow mb-6">
          {judul}
        </h2>
        {children}
      </div>
    </section>
  );
}

const WARNA = [
  "crimson", "crimson-tua", "rose", "rose-muda", "rose-pucat", "tinta", "tinta-lembut", "teks-sekunder",
  "kertas", "putih-dingin", "placeholder", "peringatan-latar", "peringatan", "peringatan-teks",
  "bahaya", "bahaya-tua", "sukses", "sukses-tua", "keping-3", "keping-4",
];

const VARIAN: VarianTombol[] = ["utama", "outline", "teks", "bahaya"];

type Anggota = { nomor: string; nama: string; institusi: string; sejak: string };
const ANGGOTA: Anggota[] = ["20261210001", "20261209003", "20261209002", "20261209001"].map((n) => ({
  nomor: `[${n}]`,
  nama: "[Nama anggota]",
  institusi: "[Institusi]",
  sejak: "[2026]",
}));

const POSISI: Array<PosisiTonjolan | "bergantian"> = ["bergantian", "kiri", "tengah", "kanan"];

export default function GaleriKomponen() {
  hanyaDev();
  return (
    <div className="min-h-dvh">
      <header className="bg-putih-dingin text-tinta">
        <div className="wadah flex flex-wrap items-center justify-between gap-4 py-5">
          <h1 className="text-[1.5rem] font-semibold">Galeri komponen INAPR</h1>
          <nav aria-label="Halaman contoh" className="flex flex-wrap gap-5 text-[0.9375rem] font-semibold">
            <Link href="/dev/komponen/n8" className="underline underline-offset-4">Pembanding N8</Link>
            <Link href="/dev/komponen/admin" className="underline underline-offset-4">AdminShell</Link>
            <Link href="/dev/komponen/anggota" className="underline underline-offset-4">AnggotaShell</Link>
            <Link href="/halaman-yang-tidak-ada" className="underline underline-offset-4">Halaman 404</Link>
          </nav>
        </div>
      </header>

      <Bagian id="token" judul="Token warna dan huruf">
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-5">
          {WARNA.map((w) => (
            <li key={w} className="overflow-hidden rounded-[12px] bg-putih shadow-kartu">
              <div className="h-14 border-b border-tinta/10" style={{ background: `var(--color-${w})` }} />
              <p className="px-3 py-2 font-mono text-[0.75rem]">{w}</p>
            </li>
          ))}
        </ul>
        <div className="mt-10 flex flex-col gap-3">
          <p className="text-tampilan font-semibold tracking-[-0.02em]">Daftar jadi anggota</p>
          <p className="text-judul font-semibold">Tinjau dan kirim</p>
          <p className="text-judul-kecil font-semibold">Data diri</p>
          <p className="text-isi">Isi Space Grotesk 17px. Periksa sekali lagi sebelum dikirim.</p>
          <p className="eyebrow text-crimson">Label mono IBM Plex Mono</p>
          <p className="font-mono text-[0.9375rem]">20261210001</p>
        </div>
      </Bagian>

      <Bagian id="tombol" judul="Tombol (permukaan terang)">
        <div className="flex flex-wrap items-center gap-4">
          {VARIAN.map((v) => (
            <Tombol key={v} varian={v}>
              {v === "teks" ? "Ubah" : `Varian ${v}`}
            </Tombol>
          ))}
          <Tombol ukuran="kecil">Unduh PDF</Tombol>
          <Tombol disabled>Nonaktif</Tombol>
          <TombolTautan href="/" varian="outline">Tautan bergaya tombol</TombolTautan>
        </div>
      </Bagian>

      <Bagian id="tombol-gelap" judul="Tombol (permukaan gelap)" gelap>
        <div className="flex flex-wrap items-center gap-4">
          {VARIAN.map((v) => (
            <Tombol key={v} varian={v} permukaan="gelap">
              {v === "teks" ? "Selengkapnya" : `Varian ${v}`}
            </Tombol>
          ))}
        </div>
      </Bagian>

      <Bagian id="pil" judul="Pil / label status">
        <div className="flex flex-wrap gap-3">
          <Pil nada="peringatan">Menunggu</Pil>
          <Pil nada="sukses">Disetujui</Pil>
          <Pil nada="bahaya">Ditolak</Pil>
          <Pil nada="sukses">Aktif</Pil>
          <Pil nada="peringatan">Segera berakhir</Pil>
          <Pil nada="bahaya">Kedaluwarsa</Pil>
          <Pil nada="peringatan">Kehadiran belum tercatat</Pil>
          <Pil nada="netral">Terkunci</Pil>
          <Pil nada="crimson">7</Pil>
        </div>
      </Bagian>

      <Bagian id="field" judul="Field">
        <PuzzlePiece sudut="kiri-atas" className="max-w-[780px]" kelasIsi="text-tinta">
          <form className="grid gap-x-7 gap-y-6 md:grid-cols-2" action="#">
            <Input name="email" label="Email" type="email" defaultValue="anindya.putri@kampus" galat="Format email belum benar. Contoh: nama@institusi.ac.id" required />
            <Input name="nama" label="Nama lengkap" defaultValue="Anindya Putri, M.Kom." required />
            <Input name="institusi" label="Asal institusi" placeholder="Universitas, lembaga, atau perusahaan" />
            <Input name="hp" label="No. HP" placeholder="08xxxxxxxxxx" inputMode="tel" petunjuk="Dipakai bila pengurus perlu menghubungi." />
            <Select
              name="area"
              label="Area riset utama"
              placeholder="Pilih area riset"
              opsi={[
                { nilai: "visi", label: "Visi komputer" },
                { nilai: "ml", label: "Pembelajaran mesin" },
                { nilai: "bio", label: "Biometrik" },
              ]}
            />
            <Input name="nonaktif" label="Field nonaktif" defaultValue="Tidak bisa diubah" disabled />
            <Textarea name="profil" label="Profil singkat" placeholder="Ceritakan singkat bidang riset kamu." className="md:col-span-2" />
            <GrupPilihan legenda="Jenis kegiatan">
              <Radio name="jenis" value="webinar" label="Webinar" defaultChecked />
              <Radio name="jenis" value="konferensi" label="Konferensi" />
            </GrupPilihan>
            <div className="flex flex-col gap-4">
              <KotakCentang name="setuju-demo" label="Saya sudah membaca dan setuju dengan Kebijakan privasi. (wajib)" defaultChecked />
              <KotakCentang name="galat-demo" label="Kotak centang dengan galat" galat="Wajib dicentang." />
            </div>
          </form>
        </PuzzlePiece>
      </Bagian>

      <Bagian id="unggah" judul="Unggah berkas">
        <DemoUnggah />
      </Bagian>

      <Bagian id="langkah" judul="Indikator langkah" gelap>
        <div className="grid gap-12 md:grid-cols-2">
          <div className="flex flex-col gap-8">
            {[1, 2, 3, 4].map((n) => (
              <IndikatorLangkah key={n} langkah={n} />
            ))}
          </div>
          <DaftarLangkah
            langkah={[
              { label: "Data diri", status: "selesai" },
              { label: "Profil", status: "selesai" },
              { label: "Pembayaran", status: "aktif" },
              { label: "Tinjau dan kirim", status: "berikutnya" },
            ]}
          />
        </div>
      </Bagian>

      <Bagian id="kartu" judul="Kartu">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_390px]">
          <ul className="flex flex-col gap-3">
            {([
              { nama: "Anindya Putri", inst: "Universitas [Nama]", tgl: "13 Des", aksen: "peringatan", pil: "Menunggu" },
              { nama: "Fajar Nugroho", inst: "PT [Nama]", tgl: "11 Des", aksen: "sukses", pil: "Disetujui" },
              { nama: "Maya Kusuma", inst: "Universitas [Nama]", tgl: "10 Des", aksen: "bahaya", pil: "Ditolak" },
            ] as const).map((b) => (
              <Kartu key={b.nama} sebagai="li" padding="rapat" aksen={b.aksen} className="grid grid-cols-[1fr_auto] items-center gap-4 sm:grid-cols-[1fr_80px_110px_auto]">
                <div>
                  <p className="font-semibold">{b.nama}</p>
                  <p className="text-[0.9375rem] text-teks-sekunder">{b.inst}</p>
                </div>
                <p className="hidden font-mono text-[0.875rem] sm:block">{b.tgl}</p>
                <Pil nada={b.aksen} className="hidden sm:inline-flex">{b.pil}</Pil>
                <Link href="#" className="font-semibold text-crimson">Periksa →</Link>
              </Kartu>
            ))}
          </ul>
          <Kartu permukaan="gelap" padding="besar">
            <p className="eyebrow text-teks-terang-lembut">Webinar berikutnya</p>
            <p className="mt-2 text-[1.75rem] font-semibold">[Judul webinar]</p>
            <p className="text-teks-terang-lembut">[TGL] · [Jam]</p>
            <Tombol varian="outline" permukaan="gelap" ukuran="kecil" className="mt-6">Buka kehadiran</Tombol>
          </Kartu>
          <Kartu permukaan="rose">Kartu rose dengan bayangan keras.</Kartu>
        </div>
      </Bagian>

      <Bagian id="tabel" judul="Tabel dan pagination" gelap>
        <Tabel<Anggota>
          keterangan="Anggota terbaru"
          permukaan="gelap"
          kunciBaris={(a) => a.nomor}
          baris={ANGGOTA}
          kolom={[
            { kunci: "nomor", judul: "No. anggota", sel: (a) => a.nomor, mono: true },
            { kunci: "nama", judul: "Nama", sel: (a) => a.nama, mono: true },
            { kunci: "inst", judul: "Institusi", sel: (a) => a.institusi, mono: true, sembunyiMobile: true },
            { kunci: "sejak", judul: "Sejak", sel: (a) => a.sejak, mono: true, rata: "kanan" },
          ]}
        />
        <Pagination halaman={4} totalHalaman={12} dasar="/dev/komponen" permukaan="gelap" className="mt-6" />
      </Bagian>

      <Bagian id="tabel-terang" judul="Tabel terang, kosong, pagination terang">
        <Tabel<Anggota>
          keterangan="Daftar kosong"
          tampilkanKeterangan
          kunciBaris={(a) => a.nomor}
          baris={[]}
          kosong="Belum ada pendaftaran."
          kolom={[
            { kunci: "nomor", judul: "No. anggota", sel: (a) => a.nomor },
            { kunci: "nama", judul: "Nama", sel: (a) => a.nama },
          ]}
        />
        <Pagination halaman={1} totalHalaman={3} dasar="/dev/komponen" kueri={{ cari: "visi" }} className="mt-6" />
      </Bagian>

      <Bagian id="dialog" judul="Dialog dan toast">
        <DemoDialogToast />
      </Bagian>

      <Bagian id="keping-n8" judul="Keping puzzle: tumpukan N8 (lebar 780)" gelap>
        <div className="max-w-[780px]">
          <TumpukanN8 />
        </div>
      </Bagian>

      <Bagian id="keping-posisi" judul="Keping puzzle: posisi tonjolan dan lebar" gelap>
        <div className="grid gap-12 lg:grid-cols-2">
          {POSISI.map((p) => (
            <div key={p}>
              <p className="eyebrow mb-3 text-teks-terang-lembut">posisiTonjolan = {p}</p>
              <PuzzleStack
                posisiTonjolan={p}
                keping={[1, 2, 3].map((n) => ({
                  kunci: String(n),
                  isi: (
                    <p className="text-tinta">
                      Keping {n}. Isi bebas, tinggi mengikuti konten.
                      {n === 2 && " Baris tambahan untuk memperlihatkan keping yang lebih tinggi dari yang lain."}
                    </p>
                  ),
                }))}
              />
            </div>
          ))}
          <div>
            <p className="eyebrow mb-3 text-teks-terang-lembut">Lebar mobile 358px (K1)</p>
            <div className="max-w-[358px]">
              <PuzzleStack
                keping={[
                  { kunci: "a", isi: <p className="text-tinta">Acara berikutnya</p> },
                  { kunci: "b", isi: <p className="text-tinta">Keanggotaan Rp100.000</p> },
                ]}
              />
            </div>
          </div>
          <div>
            <p className="eyebrow mb-3 text-teks-terang-lembut">tonjolanDi = [0], tanpa sudut besar</p>
            <PuzzleStack
              tonjolanDi={[0]}
              sudutBawaan="tidak"
              keping={[
                { kunci: "a", isi: <p className="text-tinta">Bertonjolan</p> },
                { kunci: "b", isi: <p className="text-tinta">Berlubang, tanpa tonjolan</p> },
                { kunci: "c", isi: <p className="text-tinta">Tanpa lubang (jarak 14px saja)</p> },
              ]}
            />
          </div>
        </div>
      </Bagian>

      <Bagian id="starfield" judul="Starfield" gelap>
        <p className="max-w-xl text-teks-terang-lembut">
          Latar bagian ini memakai starfield. Lapisan kedua melayang pelan dan berhenti bila sistem meminta gerak dikurangi.
        </p>
      </Bagian>

      <Bagian id="peta" judul="Peta puzzle Indonesia" gelap>
        <div className="grid gap-10 md:grid-cols-2">
          <div className="md:col-span-2">
            <p className="eyebrow mb-3 text-teks-terang-lembut">Semua pulau disorot</p>
            <PetaPuzzle />
          </div>
          {([1, 2, 3] as const).map((n) => (
            <div key={n}>
              <p className="eyebrow mb-3 text-teks-terang-lembut">Sorotan langkah {n}</p>
              <PetaPuzzle sorotan={SOROTAN_LANGKAH[n]} label={`Peta Indonesia, langkah ${n}`} className="max-w-[400px]" />
            </div>
          ))}
        </div>
      </Bagian>
    </div>
  );
}

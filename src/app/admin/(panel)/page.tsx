import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Statistik } from "@/components/admin";
import { kelasTombol } from "@/components/ui/tombol";
import { ambilRingkasan } from "@/lib/admin/data";
import { cn } from "@/lib/cn";
import { namaSapaan } from "@/lib/pendaftaran/teks";
import { formatJam, formatTanggal, formatTglBulan } from "@/lib/publik/format";
import { KepalaAdmin, PanelAdmin } from "./panel";
import { BarisPendaftaranKartu } from "./pendaftaran/baris";
import { MemuatAdmin } from "@/components/admin/memuat";

export const metadata: Metadata = { title: "Ringkasan admin", robots: { index: false, follow: false } };

const ZONA = "Asia/Jakarta";

function salam(sekarang: Date): string {
  const jam = Number(new Intl.DateTimeFormat("id-ID", { hour: "numeric", hourCycle: "h23", timeZone: ZONA }).format(sekarang));
  if (jam < 11) return "pagi";
  if (jam < 15) return "siang";
  if (jam < 18) return "sore";
  return "malam";
}

/** "Minggu, 13 Des 2026" (B1). */
function tanggalPendek(sekarang: Date): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("id-ID", { weekday: "long", day: "numeric", month: "short", year: "numeric", timeZone: ZONA })
      .formatToParts(sekarang)
      .map((x) => [x.type, x.value]),
  );
  return `${p.weekday}, ${p.day} ${String(p.month).replace(".", "")} ${p.year}`;
}

const LABEL_JENIS: Record<string, string> = { webinar: "Webinar", seminar: "Seminar", workshop: "Workshop" };

async function IsiRingkasan() {
  const r = await ambilRingkasan();
  const k = r.kegiatan;
  const jenis = k ? (LABEL_JENIS[k.jenis] ?? "Kegiatan") : "Webinar";
  return (
    <>
      <Statistik
        className="mt-9"
        item={[
          {
            label: "Menunggu diperiksa",
            nilai: r.menunggu.jumlah,
            keterangan: r.menunggu.terlamaHari === null ? "tidak ada antrean" : `terlama ${r.menunggu.terlamaHari} hari`,
          },
          {
            label: "Anggota aktif",
            nilai: r.anggota.aktif,
            keterangan: `+${r.anggota.baruBulanIni} bulan ini · ${r.anggota.segeraBerakhir} segera berakhir`,
          },
          {
            label: `${jenis} berikutnya`,
            nilai: k ? formatTglBulan(k.mulai) : "-",
            keterangan: k ? `${k.pendaftar} pendaftar` : "belum dijadwalkan",
          },
          { label: "Sertifikat terbit", nilai: r.sertifikatBulanIni, keterangan: "bulan ini" },
        ]}
      />

      <div className="mt-10 grid items-start gap-8 lg:grid-cols-[minmax(0,1fr)_390px]">
        <section aria-labelledby="perlu-diperiksa">
          <h2 id="perlu-diperiksa" className="text-[1.5rem] font-semibold">
            Perlu diperiksa
          </h2>
          {r.perluDiperiksa.length === 0 ? (
            <p className="mt-5 text-teks-sekunder">Belum ada pendaftaran.</p>
          ) : (
            <ul className="mt-5 flex flex-col gap-3">
              {r.perluDiperiksa.map((b) => (
                <BarisPendaftaranKartu key={b.id} b={b} />
              ))}
            </ul>
          )}
        </section>

        <section
          aria-labelledby="kegiatan-berikutnya"
          className="rounded-tl-[32px] rounded-tr-[14px] rounded-br-[40px] rounded-bl-[14px] bg-crimson-tua px-[30px] py-8 text-teks-terang shadow-[10px_10px_0_0_rgb(74_15_32_/_0.2)] lg:mt-0"
        >
          <p id="kegiatan-berikutnya" className="eyebrow text-teks-terang-lembut">
            {jenis} berikutnya
          </p>
          {k ? (
            <>
              <h2 className="mt-2 text-[1.75rem] leading-tight font-semibold text-putih">{k.judul}</h2>
              <p className="mt-2 text-[0.9375rem] text-teks-terang-lembut">
                {formatTanggal(k.mulai)} · {formatJam(k.mulai)}
              </p>
              <dl className="mt-6 flex gap-8">
                <div>
                  <dt className="sr-only">Terdaftar</dt>
                  <dd className="text-[2.75rem] leading-none font-bold text-putih">{k.pendaftar}</dd>
                  <dd aria-hidden="true" className="mt-1 text-[0.875rem] text-teks-terang-lembut">
                    terdaftar
                  </dd>
                </div>
                <div>
                  <dt className="sr-only">Anggota</dt>
                  <dd className="text-[2.75rem] leading-none font-bold text-putih">{k.pendaftarAnggota}</dd>
                  <dd aria-hidden="true" className="mt-1 text-[0.875rem] text-teks-terang-lembut">
                    anggota
                  </dd>
                </div>
              </dl>
              <Link href={`/admin/kehadiran?kegiatan=${k.id}`} className={cn(kelasTombol({ varian: "outline", ukuran: "kecil", permukaan: "gelap" }), "mt-7 min-h-[50px]")}>
                Buka kehadiran
              </Link>
            </>
          ) : (
            <p className="mt-3 text-[1.0625rem]">Belum ada kegiatan terjadwal.</p>
          )}
        </section>
      </div>
    </>
  );
}

/** Ringkasan admin (B1). */
export default function HalamanRingkasan() {
  return (
    <Suspense fallback={<MemuatAdmin />}>
      <PanelAdmin
        aktif="ringkasan"
        isi={(admin) => {
          const sekarang = new Date();
          return (
            <>
              <KepalaAdmin
                eyebrow="Ringkasan"
                judul={`Selamat ${salam(sekarang)}, ${namaSapaan(admin.nama)}`}
                kanan={<p className="font-mono text-[0.875rem] text-teks-sekunder">{tanggalPendek(sekarang)}</p>}
              />
              <IsiRingkasan />
            </>
          );
        }}
      />
    </Suspense>
  );
}

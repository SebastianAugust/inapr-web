// Data contoh untuk pengembangan, mengikuti board desain (B5 anggota, B6/G2 kegiatan, G4 direktori, G5 berita,
// G6 publikasi). Teks dalam kurung siku adalah placeholder desain dan sengaja dibiarkan apa adanya.
// Tanggal tetap (sekitar Desember 2026, saat board dibuat), bukan relatif terhadap hari seed dijalankan, supaya
// seed idempoten dan hasilnya sama di setiap mesin.
import { and, eq, sql } from "drizzle-orm";
import { hitungBerlakuSampai } from "@/lib/domain/keanggotaan";
import { uraiNomorAnggota } from "@/lib/domain/nomor-anggota";
import { PENGATURAN_AWAL } from "@/lib/pengaturan";
import type { Transaksi } from "./transaksi";
import {
  anggota,
  berita,
  counterNomor,
  kegiatan,
  pembayaran,
  pendaftarKegiatan,
  publikasi,
  sertifikat,
} from "./schema";

/** Instan dari jam WIB. */
const wib = (waktu: string) => new Date(`${waktu}+07:00`);
const BIAYA = Number(PENGATURAN_AWAL.biaya_keanggotaan);
const LAMA_BULAN = Number(PENGATURAN_AWAL.lama_berlaku_bulan);
const TELEPON = "08xx-xxxx-xxxx";

type ContohAnggota = {
  nomor: string;
  nama: string;
  email: string;
  institusi: string;
  areaRiset: string[];
  profilSingkat?: string;
};

/** Board B5 (urutan sesuai tabel). Masa berlaku dihitung dari tanggal di nomor anggota (= tanggal disetujui). */
const ANGGOTA_B5: ContohAnggota[] = [
  {
    nomor: "20261210001",
    nama: "Anindya Putri",
    email: "anindya@kampus.ac.id",
    institusi: "Universitas [Nama]",
    areaRiset: ["Visi komputer", "Pembelajaran mesin"],
    profilSingkat: "Dosen di [Prodi], meneliti pengenalan citra untuk deteksi penyakit tanaman.",
  },
  { nomor: "20261209003", nama: "Rizky Pratama", email: "rizky@institut.ac.id", institusi: "Institut [Nama]", areaRiset: ["Pembelajaran mesin"] },
  { nomor: "20251222002", nama: "Dewi Lestari", email: "dewi@poltek.ac.id", institusi: "Politeknik [Nama]", areaRiset: ["Pengolahan citra"] },
  { nomor: "20241120001", nama: "Fajar Nugroho", email: "fajar@pt.co.id", institusi: "PT [Nama]", areaRiset: ["Pengolahan bahasa alami"] },
  { nomor: "20261208002", nama: "Bagas Wijaya", email: "bagas@kampus.ac.id", institusi: "Universitas [Nama]", areaRiset: ["Visi komputer"] },
  { nomor: "20261207001", nama: "Citra Anjani", email: "citra@kampus.ac.id", institusi: "Universitas [Nama]", areaRiset: ["Citra medis"] },
  { nomor: "20251219004", nama: "Hana Safitri", email: "hana@riset.go.id", institusi: "Lembaga [Nama]", areaRiset: ["Pembelajaran mesin", "Citra medis"] },
  { nomor: "20261205002", nama: "Dimas Prakoso", email: "dimas@kampus.ac.id", institusi: "Universitas [Nama]", areaRiset: ["Pengolahan citra"] },
];

/** Board G4: baris direktori dengan placeholder nama dan institusi. */
const ANGGOTA_G4: ContohAnggota[] = ["20261213", "20261212", "20261211"].flatMap((hari) =>
  [1, 2, 3].map((i) => {
    const nomor = `${hari}00${i}`;
    return {
      nomor,
      nama: "[Nama anggota]",
      email: `anggota${nomor}@institusi.ac.id`,
      institusi: "[Institusi]",
      areaRiset: ["Visi komputer"],
    };
  }),
);

/** Pendaftaran yang menunggu pemeriksaan (lencana "7" di menu Pendaftaran, B1-B6). */
const PENDAFTAR_MENUNGGU = Array.from({ length: 7 }, (_, i) => ({
  nama: "[Nama pendaftar]",
  email: `pendaftar${i + 1}@institusi.ac.id`,
  institusi: "[Institusi]",
  areaRiset: ["Visi komputer", "Pembelajaran mesin"],
  dikirim: wib(`2026-12-${String(10 + i).padStart(2, "0")}T10:42:00`),
}));

type ContohKegiatan = {
  slug: string;
  judul: string;
  jenis: "webinar" | "seminar" | "workshop";
  mulai: Date;
  selesai: Date;
  lokasiAtauTautan: string;
  status: "draf" | "terbit";
  kuota?: number;
  tampilDiBeranda?: boolean;
  tautanMateri?: string;
  pendaftaranDitutup?: Date;
};

/** Teks placeholder detail kegiatan (G3). Paragraf dipisah baris kosong. */
const DESKRIPSI_KEGIATAN = "[Deskripsi kegiatan, dua atau tiga paragraf dari panitia.]\n\n[Poin materi atau agenda.]";
const PEMBICARA_CONTOH = [{ nama: "[Nama pembicara]", jabatan: "[Jabatan, institusi]" }];

/** Isi artikel (G9). Format isi berita: paragraf dipisah baris kosong, baris berawalan "> " adalah kutipan. */
const ISI_BERITA = [
  "[Paragraf pembuka berita. Satu atau dua kalimat yang merangkum isi.]",
  "[Isi berita, paragraf kedua.]",
  "> [Kutipan penting dari narasumber.]",
  "[Isi berita, paragraf ketiga.]",
].join("\n\n");

/** Board B6 (Dibuka, Penuh, Draf, Selesai) dan G2 (akan datang dan sebelumnya). */
const KEGIATAN: ContohKegiatan[] = [
  { slug: "judul-webinar-akan-datang", judul: "[Judul webinar]", jenis: "webinar", mulai: wib("2027-01-14T10:00:00"), selesai: wib("2027-01-14T12:00:00"), lokasiAtauTautan: "Daring", status: "terbit", tampilDiBeranda: true, pendaftaranDitutup: wib("2027-01-13T23:59:00") },
  { slug: "judul-seminar-akan-datang", judul: "[Judul seminar]", jenis: "seminar", mulai: wib("2027-01-21T09:00:00"), selesai: wib("2027-01-21T15:00:00"), lokasiAtauTautan: "[Lokasi]", status: "terbit", kuota: 3 },
  { slug: "judul-workshop-akan-datang", judul: "[Judul workshop]", jenis: "workshop", mulai: wib("2027-02-04T09:00:00"), selesai: wib("2027-02-04T16:00:00"), lokasiAtauTautan: "[Lokasi]", status: "terbit" },
  { slug: "judul-workshop-draf", judul: "[Judul workshop]", jenis: "workshop", mulai: wib("2027-03-04T09:00:00"), selesai: wib("2027-03-04T16:00:00"), lokasiAtauTautan: "[Lokasi]", status: "draf" },
  { slug: "judul-webinar-november", judul: "[Judul kegiatan]", jenis: "webinar", mulai: wib("2026-11-21T10:00:00"), selesai: wib("2026-11-21T12:00:00"), lokasiAtauTautan: "Daring", status: "terbit", tautanMateri: "[Tautan materi dan rekaman]" },
  { slug: "judul-seminar-oktober", judul: "[Judul kegiatan]", jenis: "seminar", mulai: wib("2026-10-17T09:00:00"), selesai: wib("2026-10-17T15:00:00"), lokasiAtauTautan: "[Lokasi]", status: "terbit", tautanMateri: "[Tautan materi dan rekaman]" },
  { slug: "judul-webinar-september", judul: "[Judul kegiatan]", jenis: "webinar", mulai: wib("2026-09-19T10:00:00"), selesai: wib("2026-09-19T12:00:00"), lokasiAtauTautan: "Daring", status: "terbit", tautanMateri: "[Tautan materi dan rekaman]" },
  { slug: "judul-workshop-agustus", judul: "[Judul kegiatan]", jenis: "workshop", mulai: wib("2026-08-22T09:00:00"), selesai: wib("2026-08-22T16:00:00"), lokasiAtauTautan: "[Lokasi]", status: "terbit", tautanMateri: "[Tautan materi dan rekaman]" },
];

type ContohBerita = { slug: string; judul: string; kategori: "berita" | "kegiatan" | "pengumuman"; ringkasan: string; terbit: Date };

/** Board G5. */
const BERITA: ContohBerita[] = [
  { slug: "judul-berita-utama", judul: "[Judul berita utama]", kategori: "berita", ringkasan: "[Ringkasan dua kalimat dari isi berita.]", terbit: wib("2026-12-15T09:00:00") },
  { slug: "judul-berita-kegiatan-1", judul: "[Judul berita]", kategori: "kegiatan", ringkasan: "[Ringkasan satu kalimat.]", terbit: wib("2026-12-08T09:00:00") },
  { slug: "judul-berita-pengumuman-1", judul: "[Judul berita]", kategori: "pengumuman", ringkasan: "[Ringkasan satu kalimat.]", terbit: wib("2026-12-01T09:00:00") },
  { slug: "judul-berita-2", judul: "[Judul berita]", kategori: "berita", ringkasan: "[Ringkasan satu kalimat.]", terbit: wib("2026-11-24T09:00:00") },
  { slug: "judul-berita-kegiatan-2", judul: "[Judul berita]", kategori: "kegiatan", ringkasan: "[Ringkasan satu kalimat.]", terbit: wib("2026-11-22T09:00:00") },
];

/** Board G6. */
const PUBLIKASI = [
  { judul: "[Judul prosiding]", jenis: "prosiding", tahun: 2026 },
  { judul: "[Judul artikel jurnal]", jenis: "jurnal", tahun: 2026 },
  { judul: "[Judul buletin]", jenis: "buletin", tahun: 2025 },
  { judul: "[Judul prosiding]", jenis: "prosiding", tahun: 2025 },
  { judul: "[Judul artikel jurnal]", jenis: "jurnal", tahun: 2024 },
] as const;

/** Masukkan anggota yang disetujui beserta pembayaran pendaftarannya. Mengembalikan id per email. */
async function isiAnggotaDisetujui(tx: Transaksi, daftar: ContohAnggota[]): Promise<Map<string, number>> {
  const ids = new Map<string, number>();
  for (const a of daftar) {
    const urai = uraiNomorAnggota(a.nomor);
    if (!urai) throw new Error(`Nomor contoh tidak valid: ${a.nomor}`);
    const disetujuiPada = wib(`${urai.tanggal}T10:00:00`);
    await tx
      .insert(anggota)
      .ignore()
      .values({
        nomorAnggota: a.nomor,
        email: a.email,
        nama: a.nama,
        institusi: a.institusi,
        telepon: TELEPON,
        areaRiset: a.areaRiset,
        profilSingkat: a.profilSingkat ?? null,
        tampilDiDirektori: true,
        statusPendaftaran: "disetujui",
        disetujuiPada,
        berlakuSampai: hitungBerlakuSampai(urai.tanggal, LAMA_BULAN),
        dibuatPada: wib(`${urai.tanggal}T08:00:00`),
      });
    const [baris] = await tx.select({ id: anggota.id }).from(anggota).where(eq(anggota.email, a.email));
    if (!baris) throw new Error(`Anggota contoh ${a.email} tidak tersimpan`);
    ids.set(a.email, baris.id);
    await pastikanPembayaran(tx, baris.id, { status: "diterima", diperiksaPada: disetujuiPada, dibuatPada: wib(`${urai.tanggal}T08:00:00`) });
    // Counter harus sudah melewati nomor contoh, supaya persetujuan berikutnya di hari itu tidak bentrok.
    await tx
      .insert(counterNomor)
      .values({ jenis: "anggota", tanggal: urai.tanggal, terakhir: urai.iterasi })
      .onDuplicateKeyUpdate({ set: { terakhir: sql`greatest(${counterNomor.terakhir}, ${urai.iterasi})` } });
  }
  return ids;
}

async function pastikanPembayaran(
  tx: Transaksi,
  anggotaId: number,
  data: { status: "menunggu" | "diterima"; diperiksaPada?: Date; dibuatPada: Date },
): Promise<void> {
  const ada = await tx
    .select({ id: pembayaran.id })
    .from(pembayaran)
    .where(and(eq(pembayaran.anggotaId, anggotaId), eq(pembayaran.jenis, "daftar")))
    .limit(1);
  if (ada.length > 0) return;
  await tx.insert(pembayaran).values({
    anggotaId,
    jenis: "daftar",
    jumlah: BIAYA,
    buktiPath: null,
    status: data.status,
    diperiksaPada: data.diperiksaPada ?? null,
    dibuatPada: data.dibuatPada,
  });
}

async function idKegiatan(tx: Transaksi, slug: string): Promise<number> {
  const [baris] = await tx.select({ id: kegiatan.id }).from(kegiatan).where(eq(kegiatan.slug, slug));
  if (!baris) throw new Error(`Kegiatan contoh ${slug} tidak tersimpan`);
  return baris.id;
}

async function daftarkan(
  tx: Transaksi,
  kegiatanId: number,
  p: { nama: string; email: string; anggotaId?: number; hadirPada?: Date },
): Promise<number> {
  await tx
    .insert(pendaftarKegiatan)
    .ignore()
    .values({
      kegiatanId,
      nama: p.nama,
      email: p.email,
      anggotaId: p.anggotaId ?? null,
      hadir: Boolean(p.hadirPada),
      hadirPada: p.hadirPada ?? null,
    });
  const [baris] = await tx
    .select({ id: pendaftarKegiatan.id })
    .from(pendaftarKegiatan)
    .where(and(eq(pendaftarKegiatan.kegiatanId, kegiatanId), eq(pendaftarKegiatan.email, p.email)));
  if (!baris) throw new Error(`Pendaftar ${p.email} tidak tersimpan`);
  return baris.id;
}

/** Isi semua data contoh. Aman dijalankan ulang: baris yang sudah ada (kunci unik sama) tidak diubah. */
export async function isiDataContoh(tx: Transaksi): Promise<Record<string, number>> {
  const idAnggota = await isiAnggotaDisetujui(tx, [...ANGGOTA_B5, ...ANGGOTA_G4]);

  for (const p of PENDAFTAR_MENUNGGU) {
    await tx
      .insert(anggota)
      .ignore()
      .values({
        email: p.email,
        nama: p.nama,
        institusi: p.institusi,
        telepon: TELEPON,
        areaRiset: p.areaRiset,
        profilSingkat: "[Profil singkat]",
        statusPendaftaran: "menunggu",
        dibuatPada: p.dikirim,
      });
    const [baris] = await tx.select({ id: anggota.id }).from(anggota).where(eq(anggota.email, p.email));
    if (baris) await pastikanPembayaran(tx, baris.id, { status: "menunggu", dibuatPada: p.dikirim });
  }

  for (const k of KEGIATAN) {
    await tx
      .insert(kegiatan)
      .ignore()
      .values({
        ...k,
        deskripsi: DESKRIPSI_KEGIATAN,
        biaya: "[Gratis]",
        pembicara: PEMBICARA_CONTOH,
        pendaftaranDitutup: k.pendaftaranDitutup ?? null,
        kuota: k.kuota ?? null,
        tampilDiBeranda: k.tampilDiBeranda ?? false,
        sertifikatAktif: true,
        tautanMateri: k.tautanMateri ?? null,
      });
  }

  const anindya = idAnggota.get("anindya@kampus.ac.id");
  const rizky = idAnggota.get("rizky@institut.ac.id");

  // Webinar mendatang (Dibuka): pendaftar anggota dan umum.
  const webinarBaru = await idKegiatan(tx, "judul-webinar-akan-datang");
  await daftarkan(tx, webinarBaru, { nama: "Anindya Putri", email: "anindya@kampus.ac.id", anggotaId: anindya });
  await daftarkan(tx, webinarBaru, { nama: "[Nama peserta]", email: "peserta1@umum.id" });

  // Seminar mendatang (Penuh): kuota 3 terisi.
  const seminarPenuh = await idKegiatan(tx, "judul-seminar-akan-datang");
  for (let i = 1; i <= 3; i++) await daftarkan(tx, seminarPenuh, { nama: "[Nama peserta]", email: `peserta${i}@umum.id` });

  // Webinar November (Selesai): Anindya hadir dan punya sertifikat; peserta umum hadir tanpa sertifikat
  // (sertifikat hanya untuk anggota); Rizky mendaftar tetapi tidak hadir.
  const webinarLalu = await idKegiatan(tx, "judul-webinar-november");
  const hadir = wib("2026-11-21T10:05:00");
  const pendaftarAnindya = await daftarkan(tx, webinarLalu, {
    nama: "Anindya Putri",
    email: "anindya@kampus.ac.id",
    anggotaId: anindya,
    hadirPada: hadir,
  });
  await daftarkan(tx, webinarLalu, { nama: "[Nama peserta]", email: "peserta1@umum.id", hadirPada: hadir });
  await daftarkan(tx, webinarLalu, { nama: "Rizky Pratama", email: "rizky@institut.ac.id", anggotaId: rizky });
  await tx
    .insert(sertifikat)
    .ignore()
    // Kode sertifikat acak (SERT- + 10 karakter base32 Crockford), tidak memakai counter nomor.
    .values({ kode: "SERT-7K2M9QXA4B", pendaftarKegiatanId: pendaftarAnindya, terbitPada: wib("2026-11-21T13:00:00") });

  for (const b of BERITA) {
    await tx
      .insert(berita)
      .ignore()
      .values({
        slug: b.slug,
        judul: b.judul,
        kategori: b.kategori,
        ringkasan: b.ringkasan,
        isi: ISI_BERITA,
        penulis: "[Nama penulis]",
        status: "terbit",
        terbitPada: b.terbit,
        dibuatPada: b.terbit,
      });
  }

  for (const p of PUBLIKASI) {
    const ada = await tx
      .select({ id: publikasi.id })
      .from(publikasi)
      .where(and(eq(publikasi.judul, p.judul), eq(publikasi.jenis, p.jenis), eq(publikasi.tahun, p.tahun)))
      .limit(1);
    if (ada.length > 0) continue;
    await tx.insert(publikasi).values({
      ...p,
      penulis: "[Penulis atau editor]",
      penerbit: "[Penerbit]",
      tautan: "[Tautan DOI]",
      berkasPath: "[Berkas PDF]",
      status: "terbit",
    });
  }

  return {
    anggotaDisetujui: ANGGOTA_B5.length + ANGGOTA_G4.length,
    pendaftarMenunggu: PENDAFTAR_MENUNGGU.length,
    kegiatan: KEGIATAN.length,
    berita: BERITA.length,
    publikasi: PUBLIKASI.length,
  };
}

"use server";

import { and, eq } from "drizzle-orm";
import { getDb } from "@/db";
import { anggota, pembayaran } from "@/db/schema";
import { jalankanTransaksi } from "@/db/transaksi";
import { pembatas } from "@/lib/batas-laju";
import { hapusBerkasPrivat, simpanBerkasPrivat } from "@/lib/berkas-privat";
import { kirimEmail } from "@/lib/email";
import { hashIp, ipKlien } from "@/lib/ip";
import { bacaBerkasForm } from "@/lib/pendaftaran/berkas-form";
import { ambilPengaturanDaftar } from "@/lib/pendaftaran/data";
import {
  FIELD_HONEYPOT_DAFTAR,
  galatPerField,
  langkahGalatPertama,
  skemaPendaftaran,
  type GalatPendaftaran,
  type HasilDaftar,
  type IsianPendaftaran, periksaTotalKiriman,
} from "@/lib/pendaftaran/skema";
import { emailPendaftaranDiterima } from "@/emails/keanggotaan";
import { namaSapaan } from "@/lib/pendaftaran/teks";

/** Maksimal 10 kiriman per IP per jam (kampus sering berbagi satu IP, jadi tidak terlalu ketat). */
const BATAS_KIRIM = 10;
const JENDELA_MS = 60 * 60 * 1000;

const PESAN_EMAIL_TERDAFTAR =
  "Email ini sudah terdaftar. Bila ini emailmu, masuk ke halaman anggota atau hubungi sekretariat INAPR.";

class EmailSudahTerdaftar extends Error {}

function isianDari(fd: FormData) {
  const teks = (k: string) => {
    const v = fd.get(k);
    return typeof v === "string" ? v : "";
  };
  return {
    email: teks("email"),
    nama: teks("nama"),
    institusi: teks("institusi"),
    telepon: teks("telepon"),
    areaRiset: fd.getAll("areaRiset").filter((v): v is string => typeof v === "string"),
    profilSingkat: teks("profilSingkat"),
    setuju: teks("setuju") === "1",
    tampilDiDirektori: teks("tampilDiDirektori") === "1",
  };
}

function galatHasil(pesan: string, galat?: GalatPendaftaran): HasilDaftar {
  return { status: "galat", pesan, galat, langkah: galat ? (langkahGalatPertama(galat) ?? undefined) : undefined };
}

function galatDuplikat(e: unknown): boolean {
  for (let g: unknown = e, i = 0; g && typeof g === "object" && i < 5; i++) {
    if ((g as { errno?: unknown }).errno === 1062) return true;
    g = (g as { cause?: unknown }).cause;
  }
  return false;
}

/**
 * Simpan anggota `menunggu` + pembayaran `menunggu` dalam satu transaksi. Pendaftar yang dulu DITOLAK memakai
 * baris lamanya (email unik); email yang sedang menunggu atau sudah disetujui ditolak.
 */
async function simpan(data: IsianPendaftaran, fotoPath: string, buktiPath: string, biaya: number): Promise<{ fotoLama: string | null }> {
  return jalankanTransaksi(getDb(), async (tx) => {
    const [lama] = await tx
      .select({ id: anggota.id, status: anggota.statusPendaftaran, fotoPath: anggota.fotoPath })
      .from(anggota)
      .where(eq(anggota.email, data.email))
      .for("update");
    if (lama && lama.status !== "ditolak") throw new EmailSudahTerdaftar();

    const nilai = {
      nama: data.nama,
      institusi: data.institusi,
      telepon: data.telepon,
      areaRiset: data.areaRiset,
      profilSingkat: data.profilSingkat || null,
      fotoPath,
      tampilDiDirektori: data.tampilDiDirektori,
      statusPendaftaran: "menunggu" as const,
    };
    let anggotaId: number;
    if (lama) {
      await tx
        .update(anggota)
        .set({ ...nilai, alasanPenolakan: null, disetujuiPada: null, disetujuiOleh: null, dibuatPada: new Date() })
        .where(and(eq(anggota.id, lama.id), eq(anggota.statusPendaftaran, "ditolak")));
      anggotaId = lama.id;
    } else {
      const [baru] = await tx.insert(anggota).values({ ...nilai, email: data.email }).$returningId();
      anggotaId = baru.id;
    }
    await tx.insert(pembayaran).values({ anggotaId, jenis: "daftar", jumlah: biaya, buktiPath, status: "menunggu" });
    return { fotoLama: lama?.fotoPath ?? null };
  });
}

/** Pengiriman akhir formulir pendaftaran (N8 "Kirim pendaftaran"). */
export async function kirimPendaftaran(fd: FormData): Promise<HasilDaftar> {
  const isian = isianDari(fd);

  // Honeypot: bot mendapat jawaban berhasil, tidak ada yang disimpan atau dikirim.
  const jebakan = fd.get(FIELD_HONEYPOT_DAFTAR);
  if (typeof jebakan === "string" && jebakan.trim() !== "") {
    return { status: "terkirim", sapaan: namaSapaan(isian.nama) || "kamu", email: isian.email.trim().toLowerCase() };
  }

  let dalamBatas: boolean;
  try {
    dalamBatas = await pembatas("daftar", BATAS_KIRIM, JENDELA_MS).coba(hashIp(await ipKlien(), "daftar"));
  } catch (e) {
    console.error("[daftar] gagal memeriksa batas laju:", e instanceof Error ? e.message : e);
    return galatHasil("Pendaftaran belum bisa dikirim karena gangguan di server. Coba lagi beberapa saat lagi.");
  }
  if (!dalamBatas) return galatHasil("Terlalu banyak percobaan pendaftaran dari jaringanmu. Coba lagi sekitar satu jam lagi.");

  const hasil = skemaPendaftaran.safeParse(isian);
  const galat: GalatPendaftaran = hasil.success ? {} : galatPerField(hasil.error);

  let pengaturan;
  try {
    pengaturan = await ambilPengaturanDaftar();
  } catch (e) {
    console.error("[daftar] gagal membaca pengaturan:", e instanceof Error ? e.message : e);
    return galatHasil("Pendaftaran belum bisa dikirim karena gangguan di server. Coba lagi beberapa saat lagi.");
  }

  const [foto, bukti] = await Promise.all([
    bacaBerkasForm(fd, "foto", pengaturan.batasUnggahByte),
    bacaBerkasForm(fd, "bukti", pengaturan.batasUnggahByte),
  ]);
  if (foto.galat) galat.foto = foto.galat;
  if (bukti.galat) galat.bukti = bukti.galat;
  if (foto.berkas && bukti.berkas) {
    const gTotal = periksaTotalKiriman(foto.berkas.isi.byteLength, bukti.berkas.isi.byteLength, pengaturan.batasTotalByte);
    if (gTotal) galat.bukti = gTotal;
  }
  if (!hasil.success || !foto.berkas || !bukti.berkas) return galatHasil("Ada isian yang perlu diperbaiki.", galat);

  const data = hasil.data;
  const db = getDb();
  // Cek awal supaya berkas tidak ditulis untuk email yang sudah terdaftar (dicek ulang di dalam transaksi).
  const [ada] = await db.select({ status: anggota.statusPendaftaran }).from(anggota).where(eq(anggota.email, data.email)).limit(1);
  if (ada && ada.status !== "ditolak") return galatHasil(PESAN_EMAIL_TERDAFTAR, { email: PESAN_EMAIL_TERDAFTAR });

  const tertulis: string[] = [];
  try {
    const fotoPath = await simpanBerkasPrivat(foto.berkas.isi, "foto", foto.berkas.jenis);
    tertulis.push(fotoPath);
    const buktiPath = await simpanBerkasPrivat(bukti.berkas.isi, "bukti", bukti.berkas.jenis);
    tertulis.push(buktiPath);
    const { fotoLama } = await simpan(data, fotoPath, buktiPath, pengaturan.biaya);
    // Foto dari pendaftaran yang dulu ditolak tidak dipakai lagi (bukti lama tetap disimpan sebagai riwayat).
    if (fotoLama && fotoLama !== fotoPath) await hapusBerkasPrivat(fotoLama);
  } catch (e) {
    await Promise.all(tertulis.map((p) => hapusBerkasPrivat(p)));
    if (e instanceof EmailSudahTerdaftar || galatDuplikat(e)) return galatHasil(PESAN_EMAIL_TERDAFTAR, { email: PESAN_EMAIL_TERDAFTAR });
    console.error("[daftar] gagal menyimpan pendaftaran:", e instanceof Error ? e.message : e);
    return galatHasil("Pendaftaran belum tersimpan karena gangguan di server. Coba lagi beberapa saat lagi.");
  }

  // Email dikirim setelah commit; kegagalan email tidak membatalkan pendaftaran.
  try {
    const email = emailPendaftaranDiterima({ nama: data.nama, institusi: data.institusi, biaya: pengaturan.biaya });
    await kirimEmail({ ke: data.email, ...email });
  } catch (e) {
    console.error("[daftar] email pendaftaran diterima gagal dikirim:", e instanceof Error ? e.message : e);
  }

  return { status: "terkirim", sapaan: namaSapaan(data.nama), email: data.email };
}

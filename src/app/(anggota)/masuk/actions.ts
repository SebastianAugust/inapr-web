"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { emailKodeMasuk } from "@/emails/auth";
import { KODE_BERLAKU_MENIT, pesanKode, skemaEmailMasuk, skemaKode } from "@/lib/auth/aturan";
import { buatTantangan, periksaKode } from "@/lib/auth/masuk-anggota";
import { akhiriSesi, mulaiSesi } from "@/lib/auth/sesi";
import { bukaTandaTangan, tandaTangani } from "@/lib/auth/token";
import { pembatas } from "@/lib/batas-laju";
import { kirimEmailDiam } from "@/lib/email";
import { getRahasiaSesi, getSiteUrl } from "@/lib/env";
import { hashIp, ipKlien } from "@/lib/ip";

const COOKIE_TANTANGAN = "inapr_masuk";
const CAKUPAN_TANTANGAN = "tantangan-masuk";
const MENIT = 60_000;

export type HasilMinta = { status: "terkirim"; email: string } | { status: "galat"; pesan: string; galatEmail?: string };
/** `kirimUlang` = kode sudah tidak bisa dipakai lagi; antarmuka menawarkan "Kirim kode baru". */
export type HasilKodeMasuk = { status: "galat"; pesan: string; kirimUlang: boolean };

const PESAN_GANGGUAN = "Permintaan belum bisa diproses karena gangguan di server. Coba lagi beberapa saat lagi.";

/** H1 langkah 1: kirim tautan dan kode. Jawaban selalu sama, terdaftar atau tidak. */
export async function mintaKodeMasuk(fd: FormData): Promise<HasilMinta> {
  const email = skemaEmailMasuk.safeParse(fd.get("email"));
  if (!email.success) {
    const pesan = email.error.issues[0]?.message ?? "Email belum benar.";
    return { status: "galat", pesan, galatEmail: pesan };
  }
  try {
    const ip = hashIp(await ipKlien(), "masuk-anggota");
    const kunciEmail = hashIp(email.data, "masuk-anggota-email");
    // Per IP 10 permintaan dan per email 3 permintaan dalam 15 menit. Batas per email berlaku untuk email apa pun.
    if (!(await pembatas("masuk-minta-ip", 10, 15 * MENIT).coba(ip)) || !(await pembatas("masuk-minta-email", 3, 15 * MENIT).coba(kunciEmail))) {
      return { status: "galat", pesan: "Terlalu banyak permintaan kode. Tunggu sekitar 15 menit, lalu coba lagi." };
    }
    const t = await buatTantangan(email.data);
    (await cookies()).set(COOKIE_TANTANGAN, tandaTangani(String(t.id), getRahasiaSesi(), CAKUPAN_TANTANGAN), {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/masuk",
      maxAge: KODE_BERLAKU_MENIT * 60,
    });
    const kirim = t.kirim;
    if (kirim) {
      // Dikirim setelah respons supaya lama pengiriman SMTP tidak membedakan email terdaftar dan tidak.
      const tautan = `${getSiteUrl()}/masuk/tautan?token=${kirim.token}`;
      const isi = emailKodeMasuk({ nama: kirim.nama, kode: kirim.kode, tautan, menit: KODE_BERLAKU_MENIT });
      after(() => kirimEmailDiam({ ke: kirim.email, subjek: isi.subjek, teks: isi.teks, html: isi.html }, "kode masuk"));
    }
    return { status: "terkirim", email: email.data };
  } catch (e) {
    console.error("[masuk] gagal membuat kode:", e instanceof Error ? e.message : e);
    return { status: "galat", pesan: PESAN_GANGGUAN };
  }
}

/** H1 langkah 2: periksa kode 6 digit. Berhasil: sesi baru, lalu dialihkan ke /akun. */
export async function masukDenganKode(fd: FormData): Promise<HasilKodeMasuk> {
  const kode = skemaKode.safeParse(fd.get("kode") ?? "");
  if (!kode.success) return { status: "galat", pesan: kode.error.issues[0]?.message ?? "Ketik 6 digit kode dari email.", kirimUlang: false };

  let anggotaId: number;
  try {
    if (!(await pembatas("masuk-kode-ip", 30, 15 * MENIT).coba(hashIp(await ipKlien(), "masuk-kode")))) {
      return { status: "galat", pesan: "Terlalu banyak percobaan kode. Tunggu sekitar 15 menit, lalu coba lagi.", kirimUlang: false };
    }
    const jar = await cookies();
    const id = Number(bukaTandaTangan(jar.get(COOKIE_TANTANGAN)?.value, getRahasiaSesi(), CAKUPAN_TANTANGAN));
    if (!Number.isSafeInteger(id) || id <= 0) return { status: "galat", pesan: pesanKode({ hasil: "tidak_berlaku" }), kirimUlang: true };

    const h = await periksaKode(id, kode.data);
    if (h.hasil !== "berhasil") {
      return { status: "galat", pesan: pesanKode(h), kirimUlang: h.hasil !== "salah" || h.sisa === 0 };
    }
    anggotaId = h.anggotaId;
    jar.set(COOKIE_TANTANGAN, "", { path: "/masuk", maxAge: 0 });
    await mulaiSesi("anggota", anggotaId);
  } catch (e) {
    console.error("[masuk] gagal memeriksa kode:", e instanceof Error ? e.message : e);
    return { status: "galat", pesan: PESAN_GANGGUAN, kirimUlang: false };
  }
  redirect("/akun");
}

/** Keluar dari halaman anggota: sesi dicabut di DB dan cookie dihapus. */
export async function keluarAnggota(): Promise<void> {
  await akhiriSesi("anggota");
  redirect("/masuk");
}

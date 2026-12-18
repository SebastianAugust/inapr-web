"use server";

import { setTimeout as jeda } from "node:timers/promises";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { z } from "zod";
import { emailResetSandi } from "@/emails/auth";
import { AKSI_AUDIT, catatAudit } from "@/lib/audit";
import {
  ADMIN_KUNCI_MENIT,
  ADMIN_MAKS_GAGAL,
  penundaanGagal,
  RESET_BERLAKU_MENIT,
  skemaEmailMasuk,
  skemaSandiBaru,
  tujuanAman,
} from "@/lib/auth/aturan";
import { buatTokenReset, cobaMasukAdmin, gantiSandiDenganToken } from "@/lib/auth/masuk-admin";
import { adminSaatIni } from "@/lib/auth/penjaga";
import { akhiriSesi, mulaiSesi } from "@/lib/auth/sesi";
import { tokenSahFormat } from "@/lib/auth/token";
import { pembatas } from "@/lib/batas-laju";
import { kirimEmailDiam } from "@/lib/email";
import { getSiteUrl } from "@/lib/env";
import { hashIp, ipKlien } from "@/lib/ip";

const MENIT = 60_000;
const PESAN_GANGGUAN = "Permintaan belum bisa diproses karena gangguan di server. Coba lagi beberapa saat lagi.";
const PESAN_SANDI_SALAH = `Email atau kata sandi salah. Setelah ${ADMIN_MAKS_GAGAL} kali salah, akun dikunci ${ADMIN_KUNCI_MENIT} menit.`;

function pesanTerkunci(menit: number): string {
  return `Terlalu banyak percobaan yang salah. Akun dikunci sementara, coba lagi dalam ${menit} menit.`;
}

export type HasilMasukAdmin = { status: "galat"; pesan: string; galat?: { email?: string; sandi?: string } };

const skemaMasuk = z.object({
  email: skemaEmailMasuk,
  sandi: z.string({ error: "Kata sandi wajib diisi." }).min(1, "Kata sandi wajib diisi.").max(1024, "Kata sandi terlalu panjang."),
});

/** A1: masuk admin. Berhasil: sesi baru (rotasi), audit, lalu dialihkan ke tujuan `ke` (hanya di bawah /admin). */
export async function masukAdmin(fd: FormData): Promise<HasilMasukAdmin> {
  const data = skemaMasuk.safeParse({ email: fd.get("email"), sandi: fd.get("sandi") });
  if (!data.success) {
    const galat: { email?: string; sandi?: string } = {};
    for (const i of data.error.issues) {
      const k = i.path[0];
      if ((k === "email" || k === "sandi") && !galat[k]) galat[k] = i.message;
    }
    return { status: "galat", pesan: "Periksa lagi isian yang ditandai.", galat };
  }
  const ke = tujuanAman(fd.get("ke"), "/admin", "/admin");

  try {
    if (!(await pembatas("admin-masuk-ip", 20, 15 * MENIT).coba(hashIp(await ipKlien(), "admin-masuk")))) {
      return { status: "galat", pesan: "Terlalu banyak percobaan masuk dari jaringanmu. Coba lagi sekitar 15 menit lagi." };
    }
    const h = await cobaMasukAdmin(data.data.email, data.data.sandi);
    if (h.status === "terkunci") return { status: "galat", pesan: pesanTerkunci(h.menit) };
    if (h.status === "salah") {
      const objek = h.akunId ? `pengguna_admin:${h.akunId}` : null;
      await catatAudit(null, AKSI_AUDIT.adminMasukGagal, objek, { akunDikenal: h.akunId !== null, gagalKe: h.baruDikunci ? ADMIN_MAKS_GAGAL : h.gagal });
      if (h.baruDikunci) await catatAudit(null, AKSI_AUDIT.adminDikunci, objek, { menit: ADMIN_KUNCI_MENIT });
      await jeda(penundaanGagal(h.baruDikunci ? ADMIN_MAKS_GAGAL : h.gagal));
      return { status: "galat", pesan: h.baruDikunci ? pesanTerkunci(ADMIN_KUNCI_MENIT) : PESAN_SANDI_SALAH };
    }
    await mulaiSesi("admin", h.admin.id);
    await catatAudit(h.admin.id, AKSI_AUDIT.adminMasuk, `pengguna_admin:${h.admin.id}`);
  } catch (e) {
    console.error("[admin] gagal masuk:", e instanceof Error ? e.message : e);
    return { status: "galat", pesan: PESAN_GANGGUAN };
  }
  redirect(ke);
}

/** Keluar admin: sesi dicabut di DB, cookie dihapus, dicatat di audit. */
export async function keluarAdmin(): Promise<void> {
  const admin = await adminSaatIni();
  await akhiriSesi("admin");
  if (admin) await catatAudit(admin.id, AKSI_AUDIT.adminKeluar, `pengguna_admin:${admin.id}`);
  redirect("/admin/masuk");
}

export type HasilMintaReset = { status: "terkirim" } | { status: "galat"; pesan: string; galatEmail?: string };

/** A5 langkah 1: kirim tautan atur ulang. Jawaban selalu sama, terdaftar atau tidak. */
export async function mintaResetSandi(fd: FormData): Promise<HasilMintaReset> {
  const email = skemaEmailMasuk.safeParse(fd.get("email"));
  if (!email.success) {
    const pesan = email.error.issues[0]?.message ?? "Email belum benar.";
    return { status: "galat", pesan, galatEmail: pesan };
  }
  try {
    const ip = hashIp(await ipKlien(), "admin-reset");
    if (!(await pembatas("admin-reset-ip", 5, 15 * MENIT).coba(ip)) || !(await pembatas("admin-reset-email", 3, 15 * MENIT).coba(hashIp(email.data, "admin-reset-email")))) {
      return { status: "galat", pesan: "Terlalu banyak permintaan. Tunggu sekitar 15 menit, lalu coba lagi." };
    }
    const r = await buatTokenReset(email.data);
    if (r) {
      await catatAudit(r.id, AKSI_AUDIT.adminMintaReset, `pengguna_admin:${r.id}`);
      const isi = emailResetSandi({ nama: r.nama, tautan: `${getSiteUrl()}/admin/lupa-kata-sandi?token=${r.token}`, menit: RESET_BERLAKU_MENIT });
      after(() => kirimEmailDiam({ ke: r.email, subjek: isi.subjek, teks: isi.teks, html: isi.html }, "atur ulang sandi"));
    }
    return { status: "terkirim" };
  } catch (e) {
    console.error("[admin] gagal membuat tautan atur ulang:", e instanceof Error ? e.message : e);
    return { status: "galat", pesan: PESAN_GANGGUAN };
  }
}

export type HasilSandiBaru = { status: "tersimpan" } | { status: "galat"; pesan: string; galat?: { sandi?: string; ulangi?: string } };

/** A5 langkah 3: simpan kata sandi baru dari tautan. Semua sesi admin akun itu dicabut. */
export async function simpanSandiBaru(fd: FormData): Promise<HasilSandiBaru> {
  const token = fd.get("token");
  if (!tokenSahFormat(token)) return { status: "galat", pesan: "Tautan atur ulang tidak sah. Minta tautan baru." };
  const data = skemaSandiBaru.safeParse({ sandi: fd.get("sandi"), ulangi: fd.get("ulangi") });
  if (!data.success) {
    const galat: { sandi?: string; ulangi?: string } = {};
    for (const i of data.error.issues) {
      const k = i.path[0];
      if ((k === "sandi" || k === "ulangi") && !galat[k]) galat[k] = i.message;
    }
    return { status: "galat", pesan: "Periksa lagi isian yang ditandai.", galat };
  }
  try {
    if (!(await pembatas("admin-sandi-ip", 10, 15 * MENIT).coba(hashIp(await ipKlien(), "admin-sandi")))) {
      return { status: "galat", pesan: "Terlalu banyak percobaan. Tunggu sekitar 15 menit, lalu coba lagi." };
    }
    const id = await gantiSandiDenganToken(token, data.data.sandi);
    if (!id) return { status: "galat", pesan: "Tautan atur ulang sudah tidak berlaku atau sudah dipakai. Minta tautan baru." };
    return { status: "tersimpan" };
  } catch (e) {
    console.error("[admin] gagal menyimpan kata sandi:", e instanceof Error ? e.message : e);
    return { status: "galat", pesan: PESAN_GANGGUAN };
  }
}

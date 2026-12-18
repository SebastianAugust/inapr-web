// Seed database. Jalankan: `npm run db:seed` (membaca .env.local). Aman dijalankan berulang kali.
//
// Isi:
// 1. Pengaturan awal (biaya, masa berlaku, ambang pengingat, batas unggah, rekening kosong). Nilai yang sudah
//    diubah admin TIDAK ditimpa.
// 2. Admin awal (superadmin) dari ADMIN_AWAL_EMAIL dan ADMIN_AWAL_PASSWORD. Bila email sudah ada, kata sandinya
//    TIDAK diubah.
// 3. Data contoh dari board desain (src/db/contoh.ts). Dilewati dengan `npm run db:seed -- --tanpa-contoh`,
//    dan selalu dilewati bila NODE_ENV=production.
import { eq } from "drizzle-orm";
import { z } from "zod";
import { PENGATURAN_AWAL } from "@/lib/pengaturan";
import { hashSandi } from "@/lib/sandi";
import { isiDataContoh } from "./contoh";
import { getDatabaseSsl, getDatabaseUrl, tujuanDatabase } from "@/lib/env";
import { closeDb, getDb, type Db } from "./index";
import { pengaturan, penggunaAdmin } from "./schema";
import { jalankanTransaksi } from "./transaksi";

const adminAwalSchema = z.object({
  email: z.email("ADMIN_AWAL_EMAIL bukan email yang valid").transform((v) => v.trim().toLowerCase()),
  sandi: z.string().min(12, "ADMIN_AWAL_PASSWORD minimal 12 karakter"),
  nama: z.string().trim().min(1).max(150),
});

async function isiPengaturan(db: Db): Promise<void> {
  const baris = Object.entries(PENGATURAN_AWAL).map(([kunci, nilai]) => ({ kunci, nilai }));
  await db.insert(pengaturan).ignore().values(baris);
  console.log(`- Pengaturan: ${baris.length} kunci dipastikan ada (nilai yang sudah ada tidak diubah).`);
}

async function isiAdminAwal(db: Db): Promise<void> {
  const email = process.env.ADMIN_AWAL_EMAIL?.trim();
  const sandi = process.env.ADMIN_AWAL_PASSWORD;
  if (!email || !sandi) {
    console.log("- Admin awal: dilewati (ADMIN_AWAL_EMAIL atau ADMIN_AWAL_PASSWORD kosong).");
    return;
  }
  const data = adminAwalSchema.parse({ email, sandi, nama: process.env.ADMIN_AWAL_NAMA?.trim() || "Admin INAPR" });
  const ada = await db.select({ id: penggunaAdmin.id }).from(penggunaAdmin).where(eq(penggunaAdmin.email, data.email));
  if (ada.length > 0) {
    console.log(`- Admin awal: ${data.email} sudah ada, tidak diubah.`);
    return;
  }
  await db
    .insert(penggunaAdmin)
    .ignore()
    .values({ email: data.email, hashSandi: await hashSandi(data.sandi), nama: data.nama, peran: "superadmin", aktif: true });
  console.log(`- Admin awal: ${data.email} dibuat sebagai superadmin.`);
}

/**
 * Cetak database tujuan (tanpa kredensial) dan tolak host non-lokal kecuali ALLOW_REMOTE_SEED=ya, supaya seed tidak
 * pernah tidak sengaja dijalankan ke database online (mis. DATABASE_URL produksi tertinggal di terminal).
 */
function pastikanTujuan(): void {
  const tujuan = tujuanDatabase(getDatabaseUrl());
  console.log(`Database tujuan: ${tujuan.teks}${getDatabaseSsl() ? " (SSL)" : ""}`);
  if (!tujuan.lokal && process.env.ALLOW_REMOTE_SEED?.trim() !== "ya") {
    throw new Error(
      `Seed ditolak: ${tujuan.host} bukan host lokal. Bila memang ingin mengisi database online ini, jalankan ulang dengan ALLOW_REMOTE_SEED=ya.`,
    );
  }
}

async function main(): Promise<void> {
  const tanpaContoh = process.argv.includes("--tanpa-contoh") || process.env.NODE_ENV === "production";
  pastikanTujuan();
  const db = getDb();
  console.log("Seed database INAPR");
  await isiPengaturan(db);
  await isiAdminAwal(db);
  if (tanpaContoh) {
    console.log("- Data contoh: dilewati.");
    return;
  }
  const ringkas = await jalankanTransaksi(db, (tx) => isiDataContoh(tx));
  console.log(
    `- Data contoh dipastikan ada: ${ringkas.anggotaDisetujui} anggota disetujui, ${ringkas.pendaftarMenunggu} pendaftaran menunggu, ` +
      `${ringkas.kegiatan} kegiatan, ${ringkas.berita} berita, ${ringkas.publikasi} publikasi.`,
  );
}

main()
  .then(() => console.log("Seed selesai."))
  .catch((error: unknown) => {
    if (error instanceof z.ZodError) {
      console.error(error.issues.map((i) => `Galat: ${i.message}`).join("\n"));
    } else {
      console.error(error instanceof Error ? (error.cause instanceof Error ? `${error.message}\n${error.cause.message}` : error.message) : error);
    }
    process.exitCode = 1;
  })
  .finally(() => closeDb());

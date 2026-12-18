// Sesi server di tabel `sesi`. Cookie berisi token acak 256 bit; tabel menyimpan SHA-256 token itu sebagai ID, jadi
// isi tabel tidak bisa dipakai untuk masuk. Cookie: httpOnly, SameSite=Lax, Secure di produksi, path "/".
// Hanya boleh dipanggil dari Server Function atau Route Handler (cookie tidak bisa ditulis saat render).
import "server-only";
import { and, eq, lt, or } from "drizzle-orm";
import { cookies } from "next/headers";
import { getDb, type Db } from "@/db";
import { sesi, type JENIS_SESI } from "@/db/schema";
import type { Transaksi } from "@/db/transaksi";
import { SESI_ADMIN_JAM, SESI_ANGGOTA_HARI } from "./aturan";
import { buatToken, hashToken, tokenSahFormat } from "./token";

export type JenisSesi = (typeof JENIS_SESI)[number];

export const COOKIE_SESI: Record<JenisSesi, string> = { admin: "inapr_admin", anggota: "inapr_anggota" };

const UMUR_DETIK: Record<JenisSesi, number> = {
  admin: SESI_ADMIN_JAM * 3600,
  anggota: SESI_ANGGOTA_HARI * 86400,
};

function opsiCookie(maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

/** Token sesi dari cookie bila formatnya sah (belum tentu masih berlaku di DB). */
export async function tokenSesi(jenis: JenisSesi): Promise<string | null> {
  const v = (await cookies()).get(COOKIE_SESI[jenis])?.value;
  return tokenSahFormat(v) ? v : null;
}

/** ID baris sesi (hash token cookie) atau null. */
export async function idSesiSaatIni(jenis: JenisSesi): Promise<string | null> {
  const t = await tokenSesi(jenis);
  return t ? hashToken(t) : null;
}

/**
 * Mulai sesi baru untuk subjek (rotasi ID sesi): sesi lama di peramban ini dicabut, sesi kedaluwarsa milik subjek
 * dibersihkan, lalu token baru diterbitkan. Jangan pernah memakai ulang token dari sebelum masuk.
 */
export async function mulaiSesi(jenis: JenisSesi, subjekId: number): Promise<void> {
  const db = getDb();
  const lama = await idSesiSaatIni(jenis);
  const sekarang = new Date();
  await db
    .delete(sesi)
    .where(
      or(
        lama ? eq(sesi.id, lama) : undefined,
        and(eq(sesi.jenis, jenis), eq(sesi.subjekId, subjekId), lt(sesi.kedaluwarsa, sekarang)),
      ),
    );
  const token = buatToken();
  const umur = UMUR_DETIK[jenis];
  await db.insert(sesi).values({
    id: hashToken(token),
    jenis,
    subjekId,
    kedaluwarsa: new Date(sekarang.getTime() + umur * 1000),
  });
  (await cookies()).set(COOKIE_SESI[jenis], token, opsiCookie(umur));
}

/** Keluar: cabut baris sesi di DB dan hapus cookie. Aman dipanggil walau belum masuk. */
export async function akhiriSesi(jenis: JenisSesi): Promise<void> {
  const id = await idSesiSaatIni(jenis);
  if (id) await getDb().delete(sesi).where(and(eq(sesi.id, id), eq(sesi.jenis, jenis)));
  (await cookies()).set(COOKIE_SESI[jenis], "", opsiCookie(0));
}

/** Cabut semua sesi milik subjek (mis. setelah kata sandi diganti atau akun dinonaktifkan). */
export async function cabutSemuaSesi(jenis: JenisSesi, subjekId: number, db: Db | Transaksi = getDb()): Promise<void> {
  await db.delete(sesi).where(and(eq(sesi.jenis, jenis), eq(sesi.subjekId, subjekId)));
}

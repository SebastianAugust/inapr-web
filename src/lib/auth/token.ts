// Pembuat dan pembanding rahasia acak. Nilai mentah hanya dikirim ke pengguna (cookie, email); DB menyimpan hash.
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

/** Token acak 256 bit, base64url (43 karakter). Dipakai untuk ID sesi, tautan masuk, dan tautan atur ulang. */
export function buatToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Format token buatan `buatToken` (menolak isi cookie atau parameter yang jelas palsu sebelum ke DB). */
export function tokenSahFormat(v: unknown): v is string {
  return typeof v === "string" && /^[A-Za-z0-9_-]{43}$/.test(v);
}

/** SHA-256 hex. Token sudah 256 bit acak, jadi hash biasa cukup (tidak perlu garam atau HMAC). */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Kode 6 digit acak kriptografis, termasuk awalan nol ("004213"). */
export function buatKode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

/**
 * Hash kode 6 digit. Ruang kode hanya sejuta, jadi SHA-256 biasa mudah dibalik bila tabel bocor; karena itu dipakai
 * HMAC dengan SESSION_SECRET dan diikat ke tantangannya (token tautan), sehingga hash dua baris tidak bisa dibandingkan.
 */
export function hashKode(kode: string, pengikat: string, rahasia: string): string {
  return createHmac("sha256", rahasia).update(`kode-masuk:${pengikat}:${kode}`).digest("hex");
}

/** Bandingkan dua string hex dengan waktu konstan. */
export function samaHex(a: string, b: string): boolean {
  const ba = Buffer.from(a, "hex");
  const bb = Buffer.from(b, "hex");
  return ba.length === bb.length && ba.length > 0 && timingSafeEqual(ba, bb);
}

/** Nilai cookie bertanda tangan `nilai.hmac` (mis. ID tantangan kode masuk). */
export function tandaTangani(nilai: string, rahasia: string, cakupan: string): string {
  return `${nilai}.${createHmac("sha256", rahasia).update(`${cakupan}:${nilai}`).digest("base64url")}`;
}

/** Kebalikan `tandaTangani`; null bila tanda tangan tidak cocok. */
export function bukaTandaTangan(isi: string | undefined, rahasia: string, cakupan: string): string | null {
  if (!isi || isi.length > 200) return null;
  const i = isi.lastIndexOf(".");
  if (i <= 0) return null;
  const nilai = isi.slice(0, i);
  const harap = tandaTangani(nilai, rahasia, cakupan);
  const a = Buffer.from(harap);
  const b = Buffer.from(isi);
  return a.length === b.length && timingSafeEqual(a, b) ? nilai : null;
}

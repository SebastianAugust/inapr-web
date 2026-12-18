// GET dan POST /api/cron/pengingat: pengingat masa berlaku (H-30 dari Pengaturan "Pengingat segera berakhir", dan H-7).
// Vercel Cron memanggil GET dengan header `Authorization: Bearer <CRON_SECRET>` (vercel.json, harian); penjadwal lain
// boleh memakai POST dengan header yang sama (docs/DEPLOY-DEMO.md). Kedua method diperiksa sama persis. Aplikasi tidak
// menjadwalkan apa pun sendiri. Aman dipanggil berulang: pengingat yang sudah terkirim tidak dikirim lagi (lihat
// src/lib/anggota/pengingat.ts). Method lain dijawab 405 oleh Next.
import { createHash, timingSafeEqual } from "node:crypto";
import { getDb } from "@/db";
import { jalankanPengingat } from "@/lib/anggota/pengingat";
import { getCronSecret } from "@/lib/env";

/** Maksimal 200 email per panggilan; beri waktu cukup untuk SMTP yang lambat. */
export const maxDuration = 60;

const HEADER_JSON = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };

function json(isi: unknown, status = 200, tambahan: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(isi), { status, headers: { ...HEADER_JSON, ...tambahan } });
}

/** Bandingkan token tanpa membocorkan panjang/isi lewat waktu (hash dulu supaya panjangnya selalu sama). */
function tokenCocok(dikirim: string, rahasia: string): boolean {
  const a = createHash("sha256").update(dikirim).digest();
  const b = createHash("sha256").update(rahasia).digest();
  return timingSafeEqual(a, b);
}

async function tangani(request: Request): Promise<Response> {
  const rahasia = getCronSecret();
  if (!rahasia) return json({ galat: "CRON_SECRET belum diatur di server." }, 503);
  const m = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "");
  if (!m || !tokenCocok(m[1]!, rahasia)) return json({ galat: "Tidak berwenang." }, 401, { "WWW-Authenticate": "Bearer" });
  try {
    const hasil = await jalankanPengingat(getDb());
    return json({ ok: true, ...hasil });
  } catch (e) {
    console.error("[cron/pengingat] gagal:", e instanceof Error ? e.message : e);
    return json({ galat: "Pengingat gagal dijalankan. Lihat log server." }, 500);
  }
}

export const GET = tangani;
export const POST = tangani;

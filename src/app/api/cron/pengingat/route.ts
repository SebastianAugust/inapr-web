// POST /api/cron/pengingat: pengingat masa berlaku (H-30 dari Pengaturan "Pengingat segera berakhir", dan H-7).
// Dipanggil cron hosting sekali sehari dengan header `Authorization: Bearer <CRON_SECRET>` (docs/DEPLOY-DEMO.md).
// Aplikasi tidak menjadwalkan apa pun sendiri. Aman dipanggil berulang: pengingat yang sudah terkirim tidak dikirim
// lagi (lihat src/lib/anggota/pengingat.ts). Method lain dijawab 405 oleh Next.
import { createHash, timingSafeEqual } from "node:crypto";
import { getDb } from "@/db";
import { jalankanPengingat } from "@/lib/anggota/pengingat";
import { getCronSecret } from "@/lib/env";

const HEADER_JSON = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };

function json(isi: unknown, status = 200): Response {
  return new Response(JSON.stringify(isi), { status, headers: HEADER_JSON });
}

/** Bandingkan token tanpa membocorkan panjang/isi lewat waktu (hash dulu supaya panjangnya selalu sama). */
function tokenCocok(dikirim: string, rahasia: string): boolean {
  const a = createHash("sha256").update(dikirim).digest();
  const b = createHash("sha256").update(rahasia).digest();
  return timingSafeEqual(a, b);
}

export async function POST(request: Request): Promise<Response> {
  const rahasia = getCronSecret();
  if (!rahasia) return json({ galat: "CRON_SECRET belum diatur di server." }, 503);
  const m = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "");
  if (!m || !tokenCocok(m[1]!, rahasia)) {
    return new Response(JSON.stringify({ galat: "Tidak berwenang." }), { status: 401, headers: { ...HEADER_JSON, "WWW-Authenticate": "Bearer" } });
  }
  try {
    const hasil = await jalankanPengingat(getDb());
    return json({ ok: true, ...hasil });
  } catch (e) {
    console.error("[cron/pengingat] gagal:", e instanceof Error ? e.message : e);
    return json({ galat: "Pengingat gagal dijalankan. Lihat log server." }, 500);
  }
}

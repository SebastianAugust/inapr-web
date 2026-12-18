// Tautan masuk dari email (M1 "Masuk sekarang"): sekali pakai, berbagi status dengan kode 6 digit.
// Berhasil: sesi anggota baru lalu ke /akun. Tidak berlaku: kembali ke /masuk dengan pesan.
import { NextResponse, type NextRequest } from "next/server";
import { pakaiTautan } from "@/lib/auth/masuk-anggota";
import { mulaiSesi } from "@/lib/auth/sesi";
import { tokenSahFormat } from "@/lib/auth/token";
import { pembatas } from "@/lib/batas-laju";
import { hashIp, ipKlien } from "@/lib/ip";

export async function GET(request: NextRequest) {
  const gagal = NextResponse.redirect(new URL("/masuk?tautan=tidak-berlaku", request.url), 303);
  const token = request.nextUrl.searchParams.get("token");
  if (!tokenSahFormat(token)) return gagal;
  try {
    if (!(await pembatas("masuk-tautan-ip", 30, 15 * 60_000).coba(hashIp(await ipKlien(), "masuk-tautan")))) return gagal;
    const anggotaId = await pakaiTautan(token);
    if (!anggotaId) return gagal;
    await mulaiSesi("anggota", anggotaId);
  } catch (e) {
    console.error("[masuk] gagal memakai tautan:", e instanceof Error ? e.message : e);
    return gagal;
  }
  const res = NextResponse.redirect(new URL("/akun", request.url), 303);
  res.headers.set("Referrer-Policy", "no-referrer");
  return res;
}

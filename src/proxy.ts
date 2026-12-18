// Proxy Next 16 (pengganti middleware). Hanya pengalihan optimistis: bila cookie sesi tidak ada atau formatnya jelas
// salah, pengunjung langsung dialihkan ke halaman masuk tanpa merender apa pun. Keabsahan sesi (DB, kedaluwarsa,
// peran) TETAP diperiksa di server oleh wajibAdmin/wajibSuperadmin/wajibAnggota di setiap halaman dan aksi.
import { NextResponse, type NextRequest } from "next/server";

const COOKIE_ADMIN = "inapr_admin";
const COOKIE_ANGGOTA = "inapr_anggota";
/** Halaman admin yang terbuka tanpa sesi; /admin/berkas menjawab 401 sendiri. */
const ADMIN_TERBUKA = ["/admin/masuk", "/admin/lupa-kata-sandi", "/admin/berkas"];

function formatTokenSah(v: string | undefined): boolean {
  return typeof v === "string" && /^[A-Za-z0-9_-]{43}$/.test(v);
}

function terbuka(path: string): boolean {
  return ADMIN_TERBUKA.some((p) => path === p || path.startsWith(`${p}/`));
}

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    if (terbuka(pathname) || formatTokenSah(request.cookies.get(COOKIE_ADMIN)?.value)) return NextResponse.next();
    const tujuan = new URL("/admin/masuk", request.url);
    if (pathname !== "/admin") tujuan.searchParams.set("ke", `${pathname}${search}`);
    return NextResponse.redirect(tujuan);
  }

  if (pathname === "/akun" || pathname.startsWith("/akun/")) {
    if (formatTokenSah(request.cookies.get(COOKIE_ANGGOTA)?.value)) return NextResponse.next();
    return NextResponse.redirect(new URL("/masuk", request.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/admin", "/admin/:path*", "/akun", "/akun/:path*"],
};

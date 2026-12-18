import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

const isDev = process.env.NODE_ENV === "development";

// CSP ditegakkan (bukan lagi Report-Only). Skrip masih 'unsafe-inline' karena CSP berbasis nonce memaksa setiap
// halaman dirender per permintaan, bertentangan dengan prerender parsial (cacheComponents); sumber lain dibatasi ke
// situs sendiri. Semua gambar dari situs sendiri (/media, /admin/berkas) atau blob: (pratinjau unggahan).
// Pengembangan: 'unsafe-eval' dibutuhkan React untuk jejak galat, ws: untuk HMR.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  `connect-src 'self'${isDev ? " ws:" : ""}`,
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
  },
  { key: "Content-Security-Policy", value: csp },
  // HSTS mulai 1 minggu, tanpa includeSubDomains/preload; naikkan bertahap setelah HTTPS stabil.
  ...(isProd ? [{ key: "Strict-Transport-Security", value: "max-age=604800" }] : []),
];

// Area admin dan anggota: jangan di-cache, jangan diindeks.
const privateHeaders = [
  { key: "Cache-Control", value: "no-store" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
  { key: "Referrer-Policy", value: "same-origin" },
];

const nextConfig: NextConfig = {
  // mysql2 dan nodemailer dimuat dengan require Node di server (tidak dibundel).
  serverExternalPackages: ["mysql2", "nodemailer"],
  // Font PDF (kartu anggota, sertifikat) dibaca dengan fs saat runtime, jadi tidak terlacak otomatis oleh build.
  outputFileTracingIncludes: {
    "/sertifikat/**": ["./src/assets/fonts/*.ttf"],
    "/akun/**": ["./src/assets/fonts/*.ttf"],
    "/admin/**": ["./src/assets/fonts/*.ttf"],
  },
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    serverActions: {
      // Pendaftaran mengirim dua berkas (foto + bukti bayar) sekaligus. Server Node sendiri (STORAGE_DRIVER=lokal):
      // masing-masing maks 5 MB + isian = 11 MB. Vercel (STORAGE_DRIVER=blob): platform menolak body di atas 4,5 MB
      // apa pun nilai ini, jadi disamakan; formulir membatasi per berkas dan total (src/lib/storage/batas.ts).
      // Dibaca saat build: STORAGE_DRIVER harus tersedia di environment build Vercel.
      bodySizeLimit: process.env.STORAGE_DRIVER?.trim().toLowerCase() === "blob" ? "4.5mb" : "11mb",
    },
  },
  images: {
    // Gambar konten (poster kegiatan, sampul berita) disajikan rute /media dari folder unggahan publik.
    localPatterns: [{ pathname: "/media/publik/**", search: "" }],
  },
  turbopack: {
    rules: {
      // Tailwind hanya untuk CSS global. CSS Module (*.module.css) dikecualikan: `as: "*.css"`
      // membuatnya diperlakukan sebagai CSS global sehingga nama kelasnya hilang.
      "*.css": {
        condition: { not: { path: /\.module\.css$/ } },
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async redirects() {
    // URL situs inapr.org lama (sebelum rebuild) dialihkan permanen ke rute baru.
    const old: Array<[string, string]> = [
      ["/index.html", "/"],
      ["/welcome.html", "/"],
      ["/activities.html", "/kegiatan"],
      ["/conferences.html", "/kegiatan"],
      ["/webinar.html", "/kegiatan"],
      ["/contact.html", "/kontak"],
      ["/memberlist.html", "/anggota"],
    ];
    return old.map(([source, destination]) => ({ source, destination, statusCode: 301 }));
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: "/api/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex" }] },
      ...["/admin", "/admin/:path*", "/akun", "/akun/:path*"].map((source) => ({
        source,
        headers: privateHeaders,
      })),
      // Tautan atur ulang kata sandi membawa token di URL: jangan pernah dikirim sebagai Referer. Harus setelah
      // privateHeaders karena header dengan kunci sama dari aturan yang lebih akhir menang.
      { source: "/admin/lupa-kata-sandi", headers: [{ key: "Referrer-Policy", value: "no-referrer" }] },
    ];
  },
};

export default nextConfig;

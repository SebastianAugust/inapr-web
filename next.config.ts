import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

// Rute situs -> berkas HTML landing (lihat landing/docs/ROUTING.md).
const siteRoutes: Array<[string, string]> = [
  ["/", "index"],
  ["/daftar", "daftar"],
  ["/kegiatan", "kegiatan"],
  ["/kegiatan/:id", "kegiatan-detail"],
  ["/webinar", "webinar"],
  ["/anggota", "anggota"],
  ["/kontak", "kontak"],
  ["/privasi", "privasi"],
  ["/berita", "berita"],
  ["/berita/:slug", "berita-detail"],
  ["/publikasi", "publikasi"],
];

// CSP hanya Report-Only (belum memblokir). Landing memakai skrip/gaya inline hasil build.
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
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
    value: "camera=(), microphone=(), geolocation=()",
  },
  { key: "Content-Security-Policy-Report-Only", value: csp },
  // HSTS (R14): mulai 1 minggu, TANPA includeSubDomains dan TANPA preload. Naikkan bertahap
  // (1 minggu -> 1 bulan -> 6 bulan) setelah HTTPS stabil di semua subdomain; lihat docs/LAUNCH-CHECKLIST.md (S-03).
  ...(isProd
    ? [
        {
          key: "Strict-Transport-Security",
          value: "max-age=604800",
        },
      ]
    : []),
];

const adminHeaders = [
  { key: "Cache-Control", value: "no-store" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "Referrer-Policy", value: "same-origin" },
];

const htmlCache = {
  key: "Cache-Control",
  value: "public, max-age=0, must-revalidate",
};

const nextConfig: NextConfig = {
  /* config options here */
  // mysql2 dan nodemailer (R15) dimuat dengan require Node (tidak dibundel) di server.
  serverExternalPackages: ["mysql2", "nodemailer"],
  // R9 audit: jangan umumkan framework lewat header X-Powered-By.
  poweredByHeader: false,
  // Source map browser tidak diterbitkan di produksi (default Next; ditulis eksplisit agar tidak diaktifkan tak sengaja).
  productionBrowserSourceMaps: false,
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async rewrites() {
    return {
      beforeFiles: [
        ...siteRoutes.map(([source, file]) => ({
          source,
          destination: `/landing/${file}.html`,
        })),
        // R9: crawler hanya membaca robots.txt / sitemap.xml di akar domain. Landing menulisnya ke /landing/
        // (draf: robots "Disallow: /", sitemap tidak dibuat -> 404).
        { source: "/robots.txt", destination: "/landing/robots.txt" },
        { source: "/sitemap.xml", destination: "/landing/sitemap.xml" },
      ],
    };
  },
  async redirects() {
    const old: Array<[string, string]> = [
      ["/index.html", "/"],
      ["/welcome.html", "/"],
      ["/activities.html", "/kegiatan"],
      ["/conferences.html", "/kegiatan"],
      ["/contact.html", "/kontak"],
      ["/memberlist.html", "/anggota"],
      ["/webinar.html", "/webinar"],
    ];
    return old.map(([source, destination]) => ({
      source,
      destination,
      statusCode: 301,
    }));
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      {
        source: "/landing/assets/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable",
          },
        ],
      },
      { source: "/landing/:file*.html", headers: [htmlCache] },
      ...siteRoutes.map(([source]) => ({ source, headers: [htmlCache] })),
      { source: "/api/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex" }] },
      // /api/public/* menetapkan Cache-Control sendiri (daftar publik boleh di-cache CDN; galat & POST no-store).
      // Route API lain default no-store.
      {
        source: "/api/:path((?!public(?:/|$)).*)",
        headers: [{ key: "Cache-Control", value: "no-store" }],
      },
      // Admin (R6): no-store, noindex/nofollow, tidak boleh di-frame. Diletakkan TERAKHIR agar menimpa aturan di atas.
      // proxy.ts juga memasang header yang sama (termasuk pada redirect/401/403 yang dijawab proxy).
      ...["/admin", "/admin/:path*", "/api/admin", "/api/admin/:path*"].map((source) => ({
        source,
        headers: adminHeaders,
      })),
      // R16: bukti bayar admin -> CSP sandbox (sama dengan UPLOAD_VIEW_CSP di lib/auth/constants.ts dan proxy.ts).
      {
        source: "/admin/berkas/:path*",
        headers: [{ key: "Content-Security-Policy", value: "sandbox; default-src 'none'" }],
      },
    ];
  },
};

export default nextConfig;

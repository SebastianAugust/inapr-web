import type { MetadataRoute } from "next";
import { getSiteUrl } from "@/lib/env";

/** robots.txt: area admin, anggota, API, dan galeri dev tidak untuk diindeks. */
export default function robots(): MetadataRoute.Robots {
  const dasar = getSiteUrl();
  return {
    rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/akun", "/masuk", "/api", "/dev"] },
    sitemap: `${dasar}/sitemap.xml`,
    host: dasar,
  };
}

import type { MetadataRoute } from "next";
import { getSiteUrl } from "@/lib/env";
import { entriSitemap } from "@/lib/publik/data";

const STATIS = ["", "/tentang", "/kegiatan", "/anggota", "/berita", "/publikasi", "/kontak", "/privasi", "/daftar"] as const;

/** sitemap.xml: halaman statis publik + kegiatan dan berita terbit (dibaca dari DB saat diminta). */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const dasar = getSiteUrl();
  const { kegiatan, berita } = await entriSitemap();
  return [
    ...STATIS.map((p) => ({ url: `${dasar}${p || "/"}`, changeFrequency: "weekly" as const, priority: p === "" ? 1 : 0.7 })),
    ...kegiatan.map((k) => ({ url: `${dasar}/kegiatan/${k.slug}`, lastModified: k.diperbarui, priority: 0.6 })),
    ...berita.map((b) => ({ url: `${dasar}/berita/${b.slug}`, lastModified: b.diperbarui, priority: 0.6 })),
  ];
}

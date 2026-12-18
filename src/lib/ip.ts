// IP klien untuk pembatasan laju. IP tidak pernah disimpan mentah: hanya HMAC-nya.
import "server-only";
import { createHmac } from "node:crypto";
import { headers } from "next/headers";
import { getRahasiaSesi } from "./env";

/** IP klien dari header proxy (entri pertama X-Forwarded-For), atau X-Real-IP. */
export async function ipKlien(): Promise<string> {
  const h = await headers();
  const xff = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  return xff || h.get("x-real-ip")?.trim() || "tanpa-ip";
}

/** HMAC-SHA256 IP dengan cakupan (mis. "kontak", "daftar") supaya hash tidak bisa dicocokkan antarfitur. */
export function hashIp(ip: string, cakupan: string): string {
  return createHmac("sha256", getRahasiaSesi()).update(`${cakupan}:${ip}`).digest("hex");
}

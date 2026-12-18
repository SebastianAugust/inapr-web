import { kegiatanDenganSlug } from "@/lib/publik/data";
import { getSiteUrl } from "@/lib/env";
import { platformPublik } from "@/lib/publik/tautan";

/** Format waktu iCalendar UTC: 20261210T063000Z. */
function waktuIcs(d: Date): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

/** Escape teks iCalendar (RFC 5545 3.3.11). */
function teksIcs(v: string): string {
  return v.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Lipat baris > 75 oktet (RFC 5545 3.1). */
function lipat(baris: string): string {
  const out: string[] = [];
  let sisa = baris;
  while (Buffer.byteLength(sisa) > 75) {
    let n = 75;
    while (Buffer.byteLength(sisa.slice(0, n)) > 75) n--;
    out.push(sisa.slice(0, n));
    sisa = ` ${sisa.slice(n)}`;
  }
  out.push(sisa);
  return out.join("\r\n");
}

/**
 * "Tambahkan ke kalender" (M2): berkas .ics kegiatan terbit. Tautan rapat tidak dimasukkan (hanya dikirim ke email
 * pendaftar); lokasi berisi nama platform dan deskripsi menautkan ke halaman kegiatan.
 */
export async function GET(_req: Request, ctx: RouteContext<"/kegiatan/[slug]/kalender">) {
  const { slug } = await ctx.params;
  const k = await kegiatanDenganSlug(slug);
  if (!k) return new Response("Kegiatan tidak ditemukan.", { status: 404, headers: { "Content-Type": "text/plain; charset=utf-8" } });

  const situs = getSiteUrl();
  const halaman = `${situs}/kegiatan/${k.slug}`;
  const selesai = k.selesai ?? new Date(k.mulai.getTime() + 2 * 3_600_000);
  const tempat = platformPublik(k.lokasiAtauTautan);
  const baris = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//INAPR//Kegiatan//ID",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:kegiatan-${k.slug}@${new URL(situs).host}`,
    `DTSTAMP:${waktuIcs(new Date())}`,
    `DTSTART:${waktuIcs(k.mulai)}`,
    `DTEND:${waktuIcs(selesai)}`,
    `SUMMARY:${teksIcs(k.judul)}`,
    `DESCRIPTION:${teksIcs(`Tautan webinar ada di email konfirmasi pendaftaran.\n${halaman}`)}`,
    ...(tempat ? [`LOCATION:${teksIcs(tempat)}`] : []),
    `URL:${halaman}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return new Response(`${baris.map(lipat).join("\r\n")}\r\n`, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="kegiatan-${k.slug}.ics"`,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

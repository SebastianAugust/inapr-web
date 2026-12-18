// Kerangka template email M1-M3: tata letak berbasis tabel dengan CSS inline (aman di Gmail, Outlook, Apple Mail),
// selalu disertai versi teks biasa. Semua penolong di sini menerima TEKS MENTAH dan meng-escape-nya sendiri, kecuali
// parameter bernama `html` yang harus sudah aman (hasil penolong lain).
//
// Tata letak mengikuti board M1-M3: kepala crimson bergradasi dengan pil logo putih, isi putih, kaki rose pucat
// berisi alamat dan kontak. Lebar 600px, menyusut di layar kecil (max-width + width 100%).
import { KONTAK } from "@/lib/navigasi";

export type IsiEmail = { subjek: string; teks: string; html: string };

/** Escape teks untuk HTML (isi elemen dan atribut). */
export function esc(v: string): string {
  return v.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] ?? c);
}

/** Warna dari token desain (DESIGN-SPEC bagian 1). */
export const WARNA_EMAIL = {
  crimson: "#7E2236",
  crimsonTua: "#4A0F20",
  tinta: "#2A1420",
  tintaLembut: "#5B2A37",
  sekunder: "#6B3A47",
  roseMuda: "#FFE9EE",
  rosePucat: "#FADCE3",
  latar: "#F3E6E9",
  kaki: "#F7EEEF",
  putih: "#FFFFFF",
  peringatanLatar: "#FBEFD5",
  teksPeringatan: "#7A5200",
  bahayaLatar: "#FBE3E1",
  bahayaTua: "#8A1C16",
} as const;

const W = WARNA_EMAIL;
export const FONT = "'Space Grotesk',Arial,Helvetica,sans-serif";
export const MONO = "'IBM Plex Mono','Courier New',Courier,monospace";

/** Baris kaki (teks biasa), sama dengan kaki HTML. */
export const KAKI_TEKS = `INAPR · ${KONTAK.alamat} · ${KONTAK.email}\nEmail ini dikirim otomatis. Butuh bantuan? Hubungi ${KONTAK.email}.`;

/** Gabungkan baris teks biasa lalu tambahkan kaki. Baris `null` dilewati (bagian opsional). */
export function teksBiasa(baris: Array<string | null>): string {
  return [...baris.filter((b): b is string => b !== null), "", KAKI_TEKS].join("\n");
}

/** Hanya http(s) dan mailto yang dijadikan tautan; selain itu (mis. placeholder "[Tautan grup]") tampil sebagai teks. */
export function bisaDitautkan(href: string): boolean {
  return /^(https?:\/\/|mailto:)/i.test(href.trim());
}

/** Tautan crimson tebal; nilai yang bukan URL tampil sebagai teks biasa. */
export function tautan(href: string, label: string = href): string {
  if (!bisaDitautkan(href)) return esc(label);
  return `<a href="${esc(href)}" style="color:${W.crimson};font-weight:bold;text-decoration:underline">${esc(label)}</a>`;
}

/** Ukuran berkas "[N] KB" seperti pil lampiran M1/M3 (dibulatkan, minimal 1 KB). */
export function ukuranKb(byte: number): string {
  return `${Math.max(1, Math.round(byte / 1024))} KB`;
}

// ---------------------------------------------------------------------------------------------------------------
// Blok isi
// ---------------------------------------------------------------------------------------------------------------

/** Judul besar ("Halo, Anindya."). */
export function judul(teks: string): string {
  return `<h1 style="margin:0 0 10px;font-family:${FONT};font-size:26px;line-height:1.25;font-weight:bold;color:${W.tinta}">${esc(teks)}</h1>`;
}

type OpsiParagraf = { warna?: string; ukuran?: number; jarakBawah?: number };

/** Paragraf dari HTML aman (gabungan esc/tautan/tebal). */
export function paragrafHtml(html: string, o: OpsiParagraf = {}): string {
  const ukuran = o.ukuran ?? 16;
  return `<p style="margin:0 0 ${o.jarakBawah ?? 16}px;font-family:${FONT};font-size:${ukuran}px;line-height:1.6;color:${o.warna ?? W.tinta}">${html}</p>`;
}

/** Paragraf dari teks mentah. */
export function paragraf(teks: string, o: OpsiParagraf = {}): string {
  return paragrafHtml(esc(teks), o);
}

/** Teks tebal (untuk dipakai di dalam paragrafHtml). */
export function tebal(teks: string): string {
  return `<strong style="font-weight:bold;color:${W.tinta}">${esc(teks)}</strong>`;
}

export type NadaKotak = "rose" | "peringatan" | "bahaya";

const NADA_KOTAK: Record<NadaKotak, { latar: string; label: string }> = {
  rose: { latar: W.roseMuda, label: W.crimson },
  peringatan: { latar: W.peringatanLatar, label: W.teksPeringatan },
  bahaya: { latar: W.bahayaLatar, label: W.bahayaTua },
};

/** Label mono huruf besar di dalam kotak ("NOMOR ANGGOTA", "ALASAN DARI PENGURUS"). */
function labelMono(teks: string, warna: string): string {
  return `<p style="margin:0 0 8px;font-family:${MONO};font-size:12px;line-height:1.4;letter-spacing:2px;text-transform:uppercase;color:${warna}">${esc(teks)}</p>`;
}

/** Kotak berwarna dengan label mono (M1 nomor anggota, M2 alasan/webinar, M3 berlaku sampai/kode). */
export function kotak(a: { nada: NadaKotak; label: string; html: string }): string {
  const n = NADA_KOTAK[a.nada];
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;border-collapse:separate">
<tr><td bgcolor="${n.latar}" style="background-color:${n.latar};border-radius:16px;padding:18px 20px">
${labelMono(a.label, n.label)}${a.html}
</td></tr></table>`;
}

/** Nilai besar di dalam kotak: angka mono (nomor anggota, kode) atau teks tebal (tanggal, judul). */
export function nilaiBesar(teks: string, o: { mono?: boolean; ukuran?: number } = {}): string {
  const font = o.mono ? MONO : FONT;
  return `<p style="margin:0 0 6px;font-family:${font};font-size:${o.ukuran ?? (o.mono ? 30 : 26)}px;line-height:1.2;font-weight:bold;color:${W.tinta};word-break:break-word">${esc(teks)}</p>`;
}

/** Keterangan kecil di dalam kotak. */
export function keteranganKotak(html: string): string {
  return `<p style="margin:0;font-family:${FONT};font-size:14px;line-height:1.5;color:${W.sekunder}">${html}</p>`;
}

/** Tombol "bulletproof": sel tabel berlatar crimson berisi tautan, tetap tampil di Outlook. */
export function tombol(href: string, label: string): string {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 20px;border-collapse:separate">
<tr><td bgcolor="${W.crimson}" style="background-color:${W.crimson};border-radius:999px">
<a href="${esc(href)}" style="display:inline-block;padding:14px 26px;font-family:${FONT};font-size:16px;line-height:1.2;font-weight:bold;color:${W.putih};text-decoration:none;border-radius:999px">${esc(label)}</a>
</td></tr></table>`;
}

/** Pil lampiran PDF ("PDF kartu-anggota.pdf [N] KB"), berjajar. */
export function pilLampiran(berkas: Array<{ nama: string; ukuranByte: number }>): string {
  const sel = berkas
    .map(
      (b) => `<td style="padding:0 10px 10px 0">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate"><tr>
<td style="border:2px solid ${W.rosePucat};border-radius:12px;padding:8px 14px;font-family:${FONT};font-size:14px;line-height:1.4;color:${W.tinta};white-space:nowrap">
<span style="background-color:${W.crimson};color:${W.putih};border-radius:6px;padding:2px 6px;font-size:11px;font-weight:bold">PDF</span>&nbsp; ${esc(b.nama)} &nbsp;<span style="color:${W.sekunder}">${ukuranKb(b.ukuranByte)}</span>
</td></tr></table></td>`,
    )
    .join("");
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 10px"><tr>${sel}</tr></table>`;
}

/** Daftar bernomor sebagai tabel (nomor di kolom kiri), karena margin <ol> berbeda-beda antar klien. */
export function daftarBernomor(butirHtml: string[]): string {
  const baris = butirHtml
    .map(
      (b, i) => `<tr>
<td valign="top" style="width:24px;padding:0 0 6px;font-family:${FONT};font-size:16px;line-height:1.6;color:${W.tinta}">${i + 1}.</td>
<td valign="top" style="padding:0 0 6px;font-family:${FONT};font-size:16px;line-height:1.6;color:${W.tinta}">${b}</td>
</tr>`,
    )
    .join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 18px">${baris}</table>`;
}

/** Penutup "Salam, [Nama Ketua] / President INAPR". */
export function salam(p: { nama: string; jabatan: string }): string {
  return paragrafHtml(`Salam,<br><strong style="font-weight:bold;color:${W.tinta}">${esc(p.nama)}</strong><br><span style="color:${W.crimson}">${esc(p.jabatan)}</span>`, {
    jarakBawah: 0,
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Dokumen
// ---------------------------------------------------------------------------------------------------------------

/**
 * Dokumen email lengkap. `isi` = HTML aman dari penolong di atas. `praheader` = cuplikan yang tampil di daftar
 * kotak masuk (disembunyikan di badan email).
 */
export function dokumen(a: { subjek: string; praheader: string; isi: string }): string {
  return `<!doctype html>
<html lang="id" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="x-apple-disable-message-reformatting">
<meta name="color-scheme" content="light">
<meta name="supported-color-schemes" content="light">
<title>${esc(a.subjek)}</title>
</head>
<body style="margin:0;padding:0;background-color:${W.latar};-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:${W.latar}">${esc(a.praheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${W.latar}" style="background-color:${W.latar}">
<tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;border-collapse:separate;background-color:${W.putih};border-radius:20px 20px 40px 20px;overflow:hidden">
<tr><td bgcolor="${W.crimson}" style="background-color:${W.crimson};background-image:linear-gradient(135deg,${W.crimsonTua} 0%,${W.crimson} 100%);padding:22px 32px">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="border-collapse:separate"><tr>
<td bgcolor="${W.putih}" style="background-color:${W.putih};border-radius:10px;padding:7px 14px;font-family:${FONT};font-size:15px;line-height:1;font-weight:bold;letter-spacing:2px;color:${W.crimson}">INAPR</td>
</tr></table>
</td></tr>
<tr><td style="padding:32px 32px 14px;font-family:${FONT};color:${W.tinta}">
${a.isi}
</td></tr>
<tr><td bgcolor="${W.kaki}" style="background-color:${W.kaki};padding:18px 32px 22px;font-family:${FONT};font-size:13px;line-height:1.6;color:${W.sekunder}">
INAPR · ${esc(KONTAK.alamat)} · ${esc(KONTAK.email)}<br>Email ini dikirim otomatis. Butuh bantuan? Hubungi ${esc(KONTAK.email)}.
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

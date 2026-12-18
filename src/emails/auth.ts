// Email autentikasi: kode dan tautan masuk anggota (M1 kiri), atur ulang kata sandi admin (A5), dan undangan
// pengurus (B11). A5 dan B11 tidak punya board email sendiri, jadi memakai kerangka dan gaya M1.
import { namaSapaan } from "@/lib/pendaftaran/teks";
import { dokumen, esc, judul, MONO, paragraf, teksBiasa, tombol, WARNA_EMAIL as W, type IsiEmail } from "./dasar";

export type { IsiEmail };

/** M1 kiri: "Tautan dan kode masuk halaman anggota". */
export function emailKodeMasuk(a: { nama: string; kode: string; tautan: string; menit: number }): IsiEmail {
  const subjek = "Tautan dan kode masuk halaman anggota";
  const sapaan = namaSapaan(a.nama);
  const kodeTampil = `${a.kode.slice(0, 3)} ${a.kode.slice(3)}`;
  const pembuka = "Pakai salah satu cara di bawah untuk masuk ke halaman anggota INAPR.";
  const berlaku = `Berlaku ${a.menit} menit dan hanya bisa dipakai sekali. Jika bukan kamu yang meminta, abaikan email ini.`;
  const teks = teksBiasa([
    `Halo, ${sapaan}.`,
    "",
    pembuka,
    "",
    `Masuk sekarang: ${a.tautan}`,
    "",
    `Atau ketik kode ini di halaman masuk: ${kodeTampil}`,
    "",
    berlaku,
  ]);
  const html = dokumen({
    subjek,
    praheader: `Kode masukmu ${kodeTampil}. ${berlaku}`,
    isi: [
      judul(`Halo, ${sapaan}.`),
      paragraf(pembuka, { jarakBawah: 20 }),
      tombol(a.tautan, "Masuk sekarang"),
      paragraf("Atau ketik kode ini di halaman masuk:", { warna: W.sekunder, jarakBawah: 6 }),
      `<p style="margin:0 0 20px;font-family:${MONO};font-size:38px;line-height:1.2;font-weight:bold;letter-spacing:8px;color:${W.crimson}">${esc(kodeTampil)}</p>`,
      paragraf(berlaku, { warna: W.sekunder, ukuran: 14, jarakBawah: 8 }),
    ].join("\n"),
  });
  return { subjek, teks, html };
}

/** A5: tautan atur ulang kata sandi admin. */
export function emailResetSandi(a: { nama: string; tautan: string; menit: number }): IsiEmail {
  const subjek = "Atur ulang kata sandi admin INAPR";
  const sapaan = namaSapaan(a.nama);
  const pembuka = "Ada permintaan membuat kata sandi baru untuk akun admin INAPR-mu.";
  const berlaku = `Tautan berlaku ${a.menit} menit dan hanya bisa dipakai sekali. Jika bukan kamu yang meminta, abaikan email ini; kata sandimu tidak berubah.`;
  const teks = teksBiasa([`Halo, ${sapaan}.`, "", pembuka, "", `Buat kata sandi baru: ${a.tautan}`, "", berlaku]);
  const html = dokumen({
    subjek,
    praheader: pembuka,
    isi: [
      judul(`Halo, ${sapaan}.`),
      paragraf(pembuka, { jarakBawah: 20 }),
      tombol(a.tautan, "Buat kata sandi baru"),
      paragraf(berlaku, { warna: W.sekunder, ukuran: 14, jarakBawah: 8 }),
    ].join("\n"),
  });
  return { subjek, teks, html };
}

/** Undangan pengurus (B11 "Undang pengurus"): tautan untuk membuat kata sandi pertama. */
export function emailUndanganPengurus(a: { nama: string; pengundang: string; peran: string; tautan: string; jam: number }): IsiEmail {
  const subjek = "Undangan pengurus INAPR";
  const sapaan = namaSapaan(a.nama);
  const pembuka = `${a.pengundang} mengundangmu menjadi ${a.peran.toLowerCase()} di panel admin INAPR.`;
  const berlaku = `Tautan berlaku ${a.jam} jam dan hanya bisa dipakai sekali. Jika kamu tidak mengenal undangan ini, abaikan email ini.`;
  const teks = teksBiasa([`Halo, ${sapaan}.`, "", pembuka, "", `Buat kata sandi: ${a.tautan}`, "", berlaku]);
  const html = dokumen({
    subjek,
    praheader: pembuka,
    isi: [
      judul(`Halo, ${sapaan}.`),
      paragraf(pembuka, { jarakBawah: 20 }),
      tombol(a.tautan, "Buat kata sandi"),
      paragraf(berlaku, { warna: W.sekunder, ukuran: 14, jarakBawah: 8 }),
    ].join("\n"),
  });
  return { subjek, teks, html };
}

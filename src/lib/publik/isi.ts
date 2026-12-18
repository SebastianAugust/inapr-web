// Isi berita dan deskripsi kegiatan disimpan sebagai markdown sederhana (bukan HTML), supaya aman dirender tanpa
// sanitasi: hasil uraian berupa data, lalu dirender sebagai elemen React (teks selalu di-escape oleh React).
//
// Yang didukung (toolbar B7: B, I, Tautan, Daftar):
// - paragraf dipisah baris kosong; baris baru di dalam paragraf dipertahankan;
// - blok yang setiap barisnya berawalan "> " adalah kutipan (G9);
// - baris berawalan "- " atau "* " adalah butir daftar;
// - **tebal**, *miring*, dan [teks](https://alamat) di dalam teks. Tautan hanya http(s), mailto, atau path situs
//   ("/..."); selain itu ditampilkan apa adanya sebagai teks.

export type BlokIsi =
  | { jenis: "paragraf"; teks: string }
  | { jenis: "kutipan"; teks: string }
  | { jenis: "daftar"; butir: string[] };

export type Inline =
  | { jenis: "teks"; teks: string }
  | { jenis: "tebal"; isi: Inline[] }
  | { jenis: "miring"; isi: Inline[] }
  | { jenis: "tautan"; href: string; isi: Inline[] };

const POLA_BUTIR = /^\s*[-*]\s+/;

export function uraiIsi(teks: string | null | undefined): BlokIsi[] {
  if (!teks) return [];
  const hasil: BlokIsi[] = [];
  for (const blokMentah of teks.replace(/\r\n?/g, "\n").split(/\n\s*\n/)) {
    const blok = blokMentah.replace(/^\n+|\s+$/g, "");
    if (!blok.trim()) continue;
    const baris = blok.split("\n");
    if (baris.every((b) => /^\s*>\s?/.test(b))) {
      const isi = baris.map((b) => b.replace(/^\s*>\s?/, "")).join("\n").trim();
      if (isi) hasil.push({ jenis: "kutipan", teks: isi });
      continue;
    }
    // Baris daftar dan baris biasa boleh bercampur dalam satu blok: kelompokkan yang berurutan.
    let paragraf: string[] = [];
    let butir: string[] = [];
    const tutupParagraf = () => {
      const t = paragraf.join("\n").trim();
      if (t) hasil.push({ jenis: "paragraf", teks: t });
      paragraf = [];
    };
    const tutupDaftar = () => {
      if (butir.length) hasil.push({ jenis: "daftar", butir });
      butir = [];
    };
    for (const b of baris) {
      if (POLA_BUTIR.test(b)) {
        tutupParagraf();
        const isi = b.replace(POLA_BUTIR, "").trim();
        if (isi) butir.push(isi);
      } else {
        tutupDaftar();
        paragraf.push(b);
      }
    }
    tutupParagraf();
    tutupDaftar();
  }
  return hasil;
}

/** Tautan yang boleh dirender sebagai <a>: http(s), mailto, atau path situs sendiri. */
export function tautanAman(href: string): boolean {
  return /^https?:\/\/[^\s<>"]+$/i.test(href) || /^mailto:[^\s@<>"]+@[^\s@<>"]+$/i.test(href) || /^\/(?!\/)[^\s<>"]*$/.test(href);
}

// **tebal** | *miring* | [teks](href). Penanda harus menempel pada teks (tidak diawali/diakhiri spasi).
const POLA_INLINE = /\*\*(?=\S)([\s\S]+?)(?<=\S)\*\*|\*(?=[^\s*])([\s\S]+?)(?<=[^\s*])\*|\[([^\]\n]+)\]\(([^)\s]+)\)/;

export function uraiInline(teks: string): Inline[] {
  const hasil: Inline[] = [];
  let sisa = teks;
  const tambahTeks = (t: string) => {
    if (!t) return;
    const akhir = hasil.at(-1);
    if (akhir?.jenis === "teks") akhir.teks += t;
    else hasil.push({ jenis: "teks", teks: t });
  };
  while (sisa) {
    const m = POLA_INLINE.exec(sisa);
    if (!m) {
      tambahTeks(sisa);
      break;
    }
    tambahTeks(sisa.slice(0, m.index));
    if (m[1] !== undefined) hasil.push({ jenis: "tebal", isi: uraiInline(m[1]) });
    else if (m[2] !== undefined) hasil.push({ jenis: "miring", isi: uraiInline(m[2]) });
    else if (m[3] !== undefined && m[4] !== undefined && tautanAman(m[4])) hasil.push({ jenis: "tautan", href: m[4], isi: uraiInline(m[3]) });
    else tambahTeks(m[0]);
    sisa = sisa.slice(m.index + m[0].length);
  }
  return hasil;
}

function polosInline(isi: Inline[]): string {
  return isi.map((x) => (x.jenis === "teks" ? x.teks : polosInline(x.isi))).join("");
}

/** Teks tanpa penanda markdown (untuk meta description, ringkasan, menit baca). */
export function teksPolos(teks: string): string {
  return polosInline(uraiInline(teks));
}

/** Seluruh isi sebagai teks polos satu baris per blok. */
export function isiPolos(teks: string | null | undefined): string {
  return uraiIsi(teks)
    .map((b) => (b.jenis === "daftar" ? b.butir.map(teksPolos).join("; ") : teksPolos(b.teks)))
    .join("\n\n");
}

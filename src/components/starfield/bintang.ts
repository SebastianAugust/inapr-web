// Pembuat ubin starfield: SVG kecil berisi bentuk kotak, segitiga, lingkaran, dan tanda tambah,
// disusun acak tapi deterministik (seed tetap) supaya hasil server dan klien sama.

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const r1 = (n: number) => Math.round(n * 10) / 10;

function bentuk(acak: () => number, x: number, y: number): string {
  const jenis = Math.floor(acak() * 6);
  const ukuran = 6 + acak() * 10; // 6..16 px
  const putar = Math.round(acak() * 90);
  const isi = acak() < 0.22; // sebagian kecil terisi penuh
  const alfa = r1(0.28 + acak() * 0.32);
  const gaya = isi
    ? `fill='%23ffe9ee' fill-opacity='${alfa}'`
    : `fill='none' stroke='%23ffe9ee' stroke-opacity='${alfa}' stroke-width='1.4' stroke-linejoin='round'`;
  const h = r1(ukuran / 2);
  const t = `transform='translate(${r1(x)} ${r1(y)}) rotate(${putar})'`;
  switch (jenis) {
    case 0:
    case 1: // kotak (paling sering, seperti di desain)
      return `<rect ${t} x='${-h}' y='${-h}' width='${r1(ukuran)}' height='${r1(ukuran)}' rx='1.5' ${gaya}/>`;
    case 2: // segitiga
      return `<path ${t} d='M0 ${-h}L${h} ${r1(h * 0.8)}L${-h} ${r1(h * 0.8)}Z' ${gaya}/>`;
    case 3: // lingkaran
      return `<circle ${t} r='${h}' ${gaya}/>`;
    default: {
      // tanda tambah (kadang diputar jadi silang)
      const l = r1(h * 0.38);
      return `<path ${t} d='M${-l} ${-h}H${l}V${-l}H${h}V${l}H${l}V${h}H${-l}V${l}H${-h}V${-l}H${-l}Z' ${gaya}/>`;
    }
  }
}

/** Ubin SVG sebagai data URL. Bentuk dijauhkan dari tepi agar tidak terpotong saat diulang. */
export function buatUbin(seed: number, sisi: number, jumlah: number): string {
  const acak = mulberry32(seed);
  const tepi = 14;
  let isi = "";
  for (let i = 0; i < jumlah; i++) {
    isi += bentuk(acak, tepi + acak() * (sisi - 2 * tepi), tepi + acak() * (sisi - 2 * tepi));
  }
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${sisi}' height='${sisi}' viewBox='0 0 ${sisi} ${sisi}'>${isi}</svg>`;
  return `url("data:image/svg+xml,${svg.replace(/</g, "%3C").replace(/>/g, "%3E").replace(/"/g, "'")}")`;
}

// Dua lapisan dengan ukuran ubin berbeda agar pengulangan tidak kentara.
export const UBIN_A = { gambar: buatUbin(2018, 620, 30), sisi: 620 };
export const UBIN_B = { gambar: buatUbin(1440, 910, 34), sisi: 910 };

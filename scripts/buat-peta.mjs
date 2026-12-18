// Membuat src/components/peta/data.ts dari Natural Earth 1:50m (paket world-atlas, domain publik).
// Jalankan: node scripts/buat-peta.mjs
// Hasil: path SVG per kelompok pulau besar (disederhanakan) + garis kisi jigsaw di atas daratan.
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { geoCentroid, geoMercator, geoPath } from "d3-geo";
import { feature } from "topojson-client";

const require = createRequire(import.meta.url);
const topo = require("world-atlas/countries-50m.json");
const indonesia = feature(
  topo,
  topo.objects.countries.geometries.find((g) => g.id === "360"),
);

const LEBAR = 1000;
const proyeksi = geoMercator().fitWidth(LEBAR, indonesia);
const jalur = geoPath(proyeksi);
const [[x0, y0], [, y1]] = jalur.bounds(indonesia);
const TINGGI = Math.ceil(y1 - y0);
const geser = ([x, y]) => [x - x0, y - y0];

// Pusat kelompok (bujur, lintang); tiap poligon masuk ke kelompok dengan pusat terdekat.
const KELOMPOK = [
  { id: "sumatra", nama: "Sumatra", pusat: [101, 0] },
  { id: "jawa", nama: "Jawa", pusat: [110, -7.3] },
  { id: "kalimantan", nama: "Kalimantan", pusat: [114, 0] },
  { id: "sulawesi", nama: "Sulawesi", pusat: [121, -2] },
  { id: "nusa-tenggara", nama: "Bali dan Nusa Tenggara", pusat: [118, -8.7] },
  { id: "maluku", nama: "Maluku", pusat: [128.5, -3] },
  { id: "papua", nama: "Papua", pusat: [137, -4] },
];

// Douglas-Peucker sederhana.
function sederhanakan(titik, toleransi) {
  if (titik.length < 4) return titik;
  const jarak = (p, a, b) => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l2 = dx * dx + dy * dy;
    if (l2 === 0) return Math.hypot(p[0] - a[0], p[1] - a[1]);
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
    return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
  };
  const simpan = new Uint8Array(titik.length);
  simpan[0] = simpan[titik.length - 1] = 1;
  const tumpuk = [[0, titik.length - 1]];
  while (tumpuk.length) {
    const [a, b] = tumpuk.pop();
    let maks = 0;
    let idx = -1;
    for (let i = a + 1; i < b; i++) {
      const d = jarak(titik[i], titik[a], titik[b]);
      if (d > maks) {
        maks = d;
        idx = i;
      }
    }
    if (maks > toleransi && idx > 0) {
      simpan[idx] = 1;
      tumpuk.push([a, idx], [idx, b]);
    }
  }
  return titik.filter((_, i) => simpan[i]);
}

const bulat = (n) => Math.round(n * 10) / 10;
const TOLERANSI = 1.1;
const LUAS_MIN = 5; // px persegi pada lebar 1000; pulau lebih kecil dibuang

const hasil = new Map(KELOMPOK.map((k) => [k.id, { ...k, d: "", cincin: [] }]));
let jumlahPoligon = 0;

for (const poligon of indonesia.geometry.coordinates) {
  const f = { type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: poligon } };
  if (jalur.area(f) < LUAS_MIN) continue;
  const [lon, lat] = geoCentroid(f);
  let terdekat = KELOMPOK[0];
  for (const k of KELOMPOK) {
    if (Math.hypot(lon - k.pusat[0], lat - k.pusat[1]) < Math.hypot(lon - terdekat.pusat[0], lat - terdekat.pusat[1])) terdekat = k;
  }
  const target = hasil.get(terdekat.id);
  for (const cincin of poligon) {
    const titik = sederhanakan(cincin.map((c) => geser(proyeksi(c))), TOLERANSI).map(([x, y]) => [bulat(x), bulat(y)]);
    if (titik.length < 4) continue;
    target.cincin.push(titik);
    target.d += `M${titik.slice(0, -1).map(([x, y]) => `${x} ${y}`).join("L")}Z`;
  }
  jumlahPoligon++;
}

// Uji titik di dalam daratan (ray casting pada cincin luar mana pun).
const semuaCincin = [...hasil.values()].flatMap((k) => k.cincin);
function diDarat([px, py]) {
  for (const r of semuaCincin) {
    let dalam = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
      const [xi, yi] = r[i];
      const [xj, yj] = r[j];
      if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) dalam = !dalam;
    }
    if (dalam) return true;
  }
  return false;
}

// Kisi jigsaw: tiap sisi sel punya tonjolan kecil ke arah acak (seed tetap).
let seed = 7;
const acak = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
const SEL = 34;
// Bentuk sisi jigsaw dalam koordinat (t sepanjang sisi, n tegak lurus), n negatif = arah tonjolan.
const BENTUK = [
  ["L", 0.36, 0],
  ["C", 0.4, 0, 0.4, -0.05, 0.38, -0.09, 0.34, -0.19, 0.42, -0.27, 0.5, -0.27],
  ["C", 0.58, -0.27, 0.66, -0.19, 0.62, -0.09, 0.6, -0.05, 0.6, 0, 0.64, 0],
  ["L", 1, 0],
];
function sisi(ax, ay, bx, by) {
  const arah = acak() < 0.5 ? 1 : -1;
  const dx = bx - ax;
  const dy = by - ay;
  // tegak lurus satuan * panjang
  const nx = -dy * arah;
  const ny = dx * arah;
  const titik = (t, n) => `${Math.round(ax + t * dx + n * nx)} ${Math.round(ay + t * dy + n * ny)}`;
  let d = `M${titik(0, 0)}`;
  for (const [cmd, ...v] of BENTUK) {
    const pasangan = [];
    for (let i = 0; i < v.length; i += 2) pasangan.push(titik(v[i], v[i + 1]));
    d += cmd + pasangan.join(" ");
  }
  return d;
}
let kisi = "";
let jumlahSisi = 0;
for (let x = SEL; x < LEBAR; x += SEL) {
  for (let y = 0; y < TINGGI; y += SEL) {
    if (diDarat([x, y + SEL / 2])) {
      kisi += sisi(x, y, x, y + SEL);
      jumlahSisi++;
    } else acak();
  }
}
for (let y = SEL; y < TINGGI; y += SEL) {
  for (let x = 0; x < LEBAR; x += SEL) {
    if (diDarat([x + SEL / 2, y])) {
      kisi += sisi(x, y, x + SEL, y);
      jumlahSisi++;
    } else acak();
  }
}

const pulau = [...hasil.values()].map(({ id, nama, d }) => ({ id, nama, d }));
const isi = `// DIBUAT OTOMATIS oleh scripts/buat-peta.mjs. Jangan diedit manual.
// Sumber: Natural Earth 1:50m (domain publik) lewat paket npm world-atlas. Proyeksi Mercator,
// disederhanakan (toleransi ${TOLERANSI}), ${jumlahPoligon} poligon dikelompokkan per pulau besar.

export type PulauId = ${pulau.map((p) => JSON.stringify(p.id)).join(" | ")};

export const PETA_LEBAR = ${LEBAR};
export const PETA_TINGGI = ${TINGGI};

export const PULAU: ReadonlyArray<{ id: PulauId; nama: string; d: string }> = ${JSON.stringify(pulau, null, 2)};

/** Garis kisi jigsaw (${jumlahSisi} sisi) di atas daratan; dipotong ke bentuk pulau saat digambar. */
export const KISI = ${JSON.stringify(kisi)};
`;
writeFileSync(new URL("../src/components/peta/data.ts", import.meta.url), isi);
console.log(`peta: ${jumlahPoligon} poligon, ${jumlahSisi} sisi kisi, ${(isi.length / 1024).toFixed(1)} KB, tinggi ${TINGGI}`);

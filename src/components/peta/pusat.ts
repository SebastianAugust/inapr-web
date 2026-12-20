/**
 * Titik tengah label sebuah pulau di peta: pusat kotak pembatas poligon terbesar pada path `d`
 * (data peta hanya memakai perintah M, L, dan Z dengan koordinat mutlak). Dipakai untuk menaruh label nama pulau
 * saat hover atau fokus keyboard. Pulau kepulauan (Nusa Tenggara, Maluku) memakai poligon terbesarnya supaya label
 * tidak jatuh di laut kosong di antara pulau.
 */
export function pusatPulau(d: string): { x: number; y: number } {
  let terbaik: { luas: number; x: number; y: number } | null = null;
  for (const poligon of d.split("M").slice(1)) {
    const angka = poligon.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
    if (angka.length < 4) continue;
    let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
    for (let i = 0; i + 1 < angka.length; i += 2) {
      x0 = Math.min(x0, angka[i]);
      x1 = Math.max(x1, angka[i]);
      y0 = Math.min(y0, angka[i + 1]);
      y1 = Math.max(y1, angka[i + 1]);
    }
    const luas = (x1 - x0) * (y1 - y0);
    if (!terbaik || luas > terbaik.luas) terbaik = { luas, x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
  }
  return terbaik ? { x: terbaik.x, y: terbaik.y } : { x: 0, y: 0 };
}

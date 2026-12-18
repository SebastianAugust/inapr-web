// Pembatas laju jendela geser di memori proses. Cukup untuk satu instance server Node (aplikasi ini menyimpan
// unggahan di disk lokal, jadi berjalan sebagai satu proses); bila kelak diskalakan, ganti dengan penyimpanan bersama.

export class PembatasLaju {
  private readonly catatan = new Map<string, number[]>();

  constructor(
    readonly batas: number,
    readonly jendelaMs: number,
  ) {}

  /** Catat satu percobaan untuk `kunci`. True bila masih di bawah batas (percobaan diizinkan). */
  coba(kunci: string, sekarang: number = Date.now()): boolean {
    const awal = sekarang - this.jendelaMs;
    const waktu = (this.catatan.get(kunci) ?? []).filter((t) => t > awal);
    if (waktu.length >= this.batas) {
      this.catatan.set(kunci, waktu);
      return false;
    }
    waktu.push(sekarang);
    this.catatan.set(kunci, waktu);
    if (this.catatan.size > 10_000) this.bersihkan(sekarang);
    return true;
  }

  /** Buang kunci yang semua catatannya sudah di luar jendela. */
  bersihkan(sekarang: number = Date.now()): void {
    const awal = sekarang - this.jendelaMs;
    for (const [k, w] of this.catatan) if (!w.some((t) => t > awal)) this.catatan.delete(k);
  }

  get jumlahKunci(): number {
    return this.catatan.size;
  }
}

/** Satu instance per nama, bertahan melewati muat ulang modul saat pengembangan (HMR). */
export function pembatas(nama: string, batas: number, jendelaMs: number): PembatasLaju {
  const g = globalThis as typeof globalThis & { __inaprPembatas?: Map<string, PembatasLaju> };
  g.__inaprPembatas ??= new Map();
  let p = g.__inaprPembatas.get(nama);
  if (!p || p.batas !== batas || p.jendelaMs !== jendelaMs) {
    p = new PembatasLaju(batas, jendelaMs);
    g.__inaprPembatas.set(nama, p);
  }
  return p;
}

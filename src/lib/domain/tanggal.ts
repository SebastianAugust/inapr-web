// Tanggal kalender (tanpa jam) menurut zona Asia/Jakarta, ditulis "YYYY-MM-DD".
// Semua aturan keanggotaan bekerja dengan tanggal kalender, bukan instan waktu, supaya "berlaku sampai 10 Des 2027"
// berarti hari yang sama bagi admin, anggota, dan server di zona mana pun.

export const ZONA_WAKTU = "Asia/Jakarta";

/** Tanggal kalender "YYYY-MM-DD". */
export type TanggalKalender = string;

const POLA = /^(\d{4})-(\d{2})-(\d{2})$/;

const formatJakarta = new Intl.DateTimeFormat("en-CA", {
  timeZone: ZONA_WAKTU,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Tanggal kalender Asia/Jakarta dari sebuah instan. */
export function tanggalJakarta(waktu: Date): TanggalKalender {
  if (Number.isNaN(waktu.getTime())) throw new RangeError("Tanggal tidak valid");
  return formatJakarta.format(waktu);
}

/** Pecah "YYYY-MM-DD" dan pastikan tanggalnya benar-benar ada (menolak 2026-02-30). */
export function uraiTanggal(tanggal: TanggalKalender): { tahun: number; bulan: number; hari: number } {
  const m = POLA.exec(tanggal);
  if (!m) throw new RangeError(`Format tanggal harus YYYY-MM-DD: ${tanggal}`);
  const [tahun, bulan, hari] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (bulan < 1 || bulan > 12 || hari < 1 || hari > hariDalamBulan(tahun, bulan)) {
    throw new RangeError(`Tanggal tidak ada: ${tanggal}`);
  }
  return { tahun, bulan, hari };
}

export function susunTanggal(tahun: number, bulan: number, hari: number): TanggalKalender {
  return `${String(tahun).padStart(4, "0")}-${String(bulan).padStart(2, "0")}-${String(hari).padStart(2, "0")}`;
}

/** Date atau "YYYY-MM-DD" menjadi tanggal kalender Jakarta yang sudah divalidasi. */
export function keTanggalKalender(nilai: Date | TanggalKalender): TanggalKalender {
  if (nilai instanceof Date) return tanggalJakarta(nilai);
  uraiTanggal(nilai);
  return nilai;
}

/** Jumlah hari dalam bulan (bulan 1-12), termasuk tahun kabisat. */
export function hariDalamBulan(tahun: number, bulan: number): number {
  return new Date(Date.UTC(tahun, bulan, 0)).getUTCDate();
}

/**
 * Tambah N bulan kalender. Bila tanggal tujuan tidak ada (31 Jan + 1 bulan), dipakai hari terakhir bulan tujuan
 * (28 atau 29 Feb).
 */
export function tambahBulan(tanggal: TanggalKalender, bulan: number): TanggalKalender {
  if (!Number.isInteger(bulan)) throw new RangeError("Jumlah bulan harus bilangan bulat");
  const t = uraiTanggal(tanggal);
  const indeks = t.tahun * 12 + (t.bulan - 1) + bulan;
  const tahunBaru = Math.floor(indeks / 12);
  const bulanBaru = (indeks % 12) + 1;
  return susunTanggal(tahunBaru, bulanBaru, Math.min(t.hari, hariDalamBulan(tahunBaru, bulanBaru)));
}

/** Selisih hari kalender b - a (positif bila b sesudah a). */
export function selisihHari(a: TanggalKalender, b: TanggalKalender): number {
  const x = uraiTanggal(a);
  const y = uraiTanggal(b);
  return Math.round((Date.UTC(y.tahun, y.bulan - 1, y.hari) - Date.UTC(x.tahun, x.bulan - 1, x.hari)) / 86_400_000);
}

/** Tambah (atau kurangi) N hari kalender. */
export function tambahHari(tanggal: TanggalKalender, hari: number): TanggalKalender {
  if (!Number.isInteger(hari)) throw new RangeError("Jumlah hari harus bilangan bulat");
  const t = uraiTanggal(tanggal);
  const d = new Date(Date.UTC(t.tahun, t.bulan - 1, t.hari + hari));
  return susunTanggal(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

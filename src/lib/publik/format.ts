// Format tampilan untuk halaman publik. Semua tanggal dan jam ditampilkan menurut WIB (Asia/Jakarta).
import { ZONA_WAKTU } from "@/lib/domain/tanggal";

const bagianFmt = new Intl.DateTimeFormat("id-ID", {
  timeZone: ZONA_WAKTU,
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

const BULAN_PENDEK: Record<string, string> = {
  Januari: "Jan",
  Februari: "Feb",
  Maret: "Mar",
  April: "Apr",
  Mei: "Mei",
  Juni: "Jun",
  Juli: "Jul",
  Agustus: "Agu",
  September: "Sep",
  Oktober: "Okt",
  November: "Nov",
  Desember: "Des",
};

export type BagianTanggal = {
  /** Tanggal tanpa nol di depan, mis. "7". */
  tgl: string;
  /** Nama bulan lengkap, mis. "Januari". */
  bulan: string;
  /** Singkatan tiga huruf, mis. "Jan", "Agu". */
  bulanPendek: string;
  tahun: string;
  /** Jam WIB dengan titik, mis. "09.30". */
  jam: string;
};

export function bagianTanggal(waktu: Date): BagianTanggal {
  const p = Object.fromEntries(bagianFmt.formatToParts(waktu).map((x) => [x.type, x.value]));
  const bulan = p.month ?? "";
  return {
    tgl: p.day ?? "",
    bulan,
    bulanPendek: BULAN_PENDEK[bulan] ?? bulan.slice(0, 3),
    tahun: p.year ?? "",
    jam: `${p.hour ?? "00"}.${p.minute ?? "00"}`,
  };
}

/** "14 Januari 2027". */
export function formatTanggal(waktu: Date): string {
  const b = bagianTanggal(waktu);
  return `${b.tgl} ${b.bulan} ${b.tahun}`;
}

/** "10.00 WIB" atau "10.00–12.00 WIB" bila selesai di hari yang sama. */
export function formatJam(mulai: Date, selesai?: Date | null): string {
  const a = bagianTanggal(mulai);
  if (!selesai) return `${a.jam} WIB`;
  const b = bagianTanggal(selesai);
  const hariSama = a.tgl === b.tgl && a.bulan === b.bulan && a.tahun === b.tahun;
  return hariSama && a.jam !== b.jam ? `${a.jam}–${b.jam} WIB` : `${a.jam} WIB`;
}

/** "Rp100.000" (tanpa spasi, seperti desain). */
export function formatRupiah(jumlah: number): string {
  return `Rp${Math.round(jumlah).toLocaleString("id-ID")}`;
}

/** Perkiraan waktu baca dengan 200 kata per menit, minimal 1. */
export function menitBaca(teks: string): number {
  const kata = teks.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(kata / 200));
}

const BULAN_PANJANG = Object.keys(BULAN_PENDEK);

/**
 * Tanggal kalender "YYYY-MM-DD" (mis. berlaku_sampai) tanpa konversi zona waktu: "10 Desember 2027", atau
 * "10 Des 2027" dengan `pendek`.
 */
export function formatTanggalKalender(tanggal: string, pendek = false): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(tanggal);
  if (!m) return tanggal;
  const bulan = BULAN_PANJANG[Number(m[2]) - 1] ?? m[2];
  return `${Number(m[3])} ${pendek ? (BULAN_PENDEK[bulan] ?? bulan) : bulan} ${m[1]}`;
}

/** "13 Des" (daftar admin B1, B9). */
export function formatTglBulan(waktu: Date): string {
  const b = bagianTanggal(waktu);
  return `${b.tgl} ${b.bulanPendek}`;
}

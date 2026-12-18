import { notFound } from "next/navigation";

/**
 * Penjaga halaman /dev: di produksi langsung 404 SEBELUM merender isi apa pun.
 * Wajib dipanggil di awal setiap page (bukan hanya di layout): dengan Cache Components, page dirender
 * paralel dengan layout, sehingga penjaga di layout saja masih membocorkan isi page di payload RSC.
 */
export function hanyaDev(): void {
  if (process.env.NODE_ENV === "production") notFound();
}

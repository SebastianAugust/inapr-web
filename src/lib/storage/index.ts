// Pintu tunggal penyimpanan berkas. Driver dipilih dari STORAGE_DRIVER sekali per instance:
//   lokal (bawaan) -> folder UPLOAD_DIR; blob -> Vercel Blob (BLOB_READ_WRITE_TOKEN).
import "server-only";
import { getBlobToken, getStorageDriver, getUploadDir } from "@/lib/env";
import { buatPenyimpananBlob } from "./blob";
import { GalatPenyimpanan, type PenyimpananBerkas } from "./jenis";
import { buatPenyimpananLokal } from "./lokal";

export { GalatPenyimpanan, POLA_KUNCI, type AliranBerkas, type NamaDriver, type PenyimpananBerkas } from "./jenis";
export { batasKerasUnggah, batasTotalKiriman } from "./batas";

const g = globalThis as typeof globalThis & { __inaprPenyimpanan?: { kunci: string; p: PenyimpananBerkas } };

/** Penyimpanan aktif. Konfigurasi salah (driver tidak dikenal, token kosong) = GalatPenyimpanan yang jelas. */
export function penyimpanan(): PenyimpananBerkas {
  let driver: "lokal" | "blob";
  try {
    driver = getStorageDriver();
  } catch (e) {
    throw new GalatPenyimpanan(e instanceof Error ? e.message : "STORAGE_DRIVER tidak valid.");
  }
  const kunci = driver === "blob" ? "blob" : `lokal:${getUploadDir()}`;
  if (g.__inaprPenyimpanan?.kunci !== kunci) {
    let p: PenyimpananBerkas;
    if (driver === "blob") {
      let token: string;
      try {
        token = getBlobToken();
      } catch (e) {
        throw new GalatPenyimpanan(e instanceof Error ? e.message : "BLOB_READ_WRITE_TOKEN belum diatur.");
      }
      p = buatPenyimpananBlob(token);
    } else {
      p = buatPenyimpananLokal(getUploadDir());
    }
    g.__inaprPenyimpanan = { kunci, p };
  }
  return g.__inaprPenyimpanan.p;
}

/** Jenis konten dari ekstensi kunci buatan server. */
export function jenisKontenDariKunci(kunci: string): string {
  if (kunci.endsWith(".pdf")) return "application/pdf";
  if (kunci.endsWith(".png")) return "image/png";
  return "image/jpeg";
}

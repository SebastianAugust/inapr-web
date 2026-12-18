// Batas unggah yang ditentukan lingkungan server (bukan pengaturan admin). Pengaturan admin "batas_upload_mb" tidak
// pernah bisa melebihi batasKerasUnggah(). Nilai ini dikirim ke klien lewat props, jadi teks bantuan dan pesan galat
// di formulir selalu mengikuti driver yang aktif.
import "server-only";
import { getStorageDriver, getUploadMaksMb } from "@/lib/env";
import { BATAS_BODY_SERVERLESS_BYTE, BATAS_UNGGAH_BYTE, CADANGAN_FORMULIR_BYTE, UPLOAD_MAKS_MB_SERVERLESS } from "@/lib/unggah";

const MB = 1024 * 1024;

/** Ruang maksimum untuk berkas dalam satu permintaan serverless. */
const MAKS_SERVERLESS = BATAS_BODY_SERVERLESS_BYTE - CADANGAN_FORMULIR_BYTE;

function serverless(): boolean {
  try {
    return getStorageDriver() === "blob";
  } catch {
    return false;
  }
}

/**
 * Batas keras per berkas (byte): lokal = UPLOAD_MAKS_MB atau 5 MB (DESIGN-SPEC), maksimal 5 MB; blob = UPLOAD_MAKS_MB
 * atau 4 MB, dan tidak pernah melebihi batas body serverless dikurangi cadangan isian.
 */
export function batasKerasUnggah(): number {
  let mb: number | undefined;
  try {
    mb = getUploadMaksMb();
  } catch {
    mb = undefined; // nilai tidak valid dilaporkan validasi env produksi; di sini pakai bawaan yang aman
  }
  if (serverless()) return Math.min(Math.floor((mb ?? UPLOAD_MAKS_MB_SERVERLESS) * MB), MAKS_SERVERLESS, BATAS_UNGGAH_BYTE);
  return Math.min(Math.floor((mb ?? BATAS_UNGGAH_BYTE / MB) * MB), BATAS_UNGGAH_BYTE);
}

/**
 * Batas total berkas dalam satu kiriman formulir (byte), atau null bila tidak ada batas platform (driver lokal:
 * server Node sendiri, bodySizeLimit 11 MB). Dipakai pendaftaran yang mengirim foto + bukti sekaligus.
 */
export function batasTotalKiriman(): number | null {
  return serverless() ? MAKS_SERVERLESS : null;
}

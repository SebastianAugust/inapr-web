import bcrypt from "bcryptjs";

/** Biaya bcrypt (2^12 putaran): sekitar 0,2-0,4 detik per hash di bcryptjs murni JS. */
export const BIAYA_BCRYPT = 12;

/** Hash kata sandi admin (bcryptjs, murni JS supaya tidak butuh modul native). */
export function hashSandi(sandi: string): Promise<string> {
  return bcrypt.hash(sandi, BIAYA_BCRYPT);
}

/** Bandingkan kata sandi dengan hash tersimpan (waktu konstan di dalam bcrypt). */
export function cocokkanSandi(sandi: string, hash: string): Promise<boolean> {
  return bcrypt.compare(sandi, hash);
}

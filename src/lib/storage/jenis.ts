// Antarmuka penyimpanan berkas unggahan (foto anggota, bukti bayar, tanda tangan, gambar/PDF konten). Kode aplikasi
// hanya memakai antarmuka ini; driver dipilih lewat STORAGE_DRIVER (lihat ./index.ts). Kunci berkas adalah path
// relatif buatan server ("foto/<32 hex>.jpg", "publik/berita/<32 hex>.png"), tidak pernah dari masukan pengguna.

export type NamaDriver = "lokal" | "blob";

export type AliranBerkas = { aliran: ReadableStream<Uint8Array>; ukuran: number };

export interface PenyimpananBerkas {
  readonly driver: NamaDriver;
  /** Simpan berkas baru. Tidak pernah menimpa: kunci yang sudah ada = galat. */
  simpan(kunci: string, isi: Uint8Array, jenisKonten: string): Promise<void>;
  /** Isi lengkap berkas (mis. untuk disematkan di PDF), null bila tidak ada. */
  baca(kunci: string): Promise<Uint8Array | null>;
  /** Isi berkas sebagai aliran untuk dikirim route (tanpa menampung seluruh berkas di memori), null bila tidak ada. */
  bacaAliran(kunci: string): Promise<AliranBerkas | null>;
  /** Hapus berkas. Berkas yang tidak ada dianggap berhasil. */
  hapus(kunci: string): Promise<void>;
  /** Ukuran berkas dalam byte, null bila tidak ada. */
  ukuran(kunci: string): Promise<number | null>;
}

/** Pola kunci yang boleh dipakai driver mana pun (lapisan pengaman kedua setelah pola di modul pemanggil). */
export const POLA_KUNCI = /^(?:foto|bukti|ttd|publik\/(?:kegiatan|berita|publikasi))\/[a-f0-9]{32}\.(?:jpg|png|pdf)$/;

/**
 * Galat penyimpanan dengan pesan yang aman dicatat di log (tanpa token atau URL berkas). Pemanggil menampilkan pesan
 * umum ke pengguna dan mencatat `message` ini.
 */
export class GalatPenyimpanan extends Error {
  constructor(
    message: string,
    readonly sebab?: string,
  ) {
    super(message);
    this.name = "GalatPenyimpanan";
  }
}

export function pastikanKunci(kunci: string): void {
  if (!POLA_KUNCI.test(kunci)) throw new GalatPenyimpanan("Kunci berkas tidak valid.");
}

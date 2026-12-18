// Pembacaan berkas unggahan dari FormData di server (N2 bukti/foto, H4 bukti perpanjangan): aturan yang sama di
// semua formulir. Ukuran dicek sebelum isi dibaca; jenis ditentukan dari isi berkas (magic bytes), bukan nama/MIME.
import "server-only";
import { JENIS_DIIZINKAN, jenisDariMagic, periksaBerkas, type JenisBerkas, type KonteksBerkas } from "./skema";

export type BerkasMasuk = { isi: Uint8Array; jenis: JenisBerkas };

/** Baca satu berkas dari FormData dan periksa ukuran + jenis sebenarnya. */
export async function bacaBerkasForm(fd: FormData, nama: KonteksBerkas, batasByte: number): Promise<{ berkas?: BerkasMasuk; galat?: string }> {
  const nilai = fd.get(nama);
  if (!(nilai instanceof File) || nilai.size === 0) return { galat: periksaBerkas(null, nama, batasByte) ?? undefined };
  // Ukuran dicek sebelum isi dibaca ke memori (jenis diisi jenis sah pertama supaya hanya ukuran yang dinilai).
  const galatUkuran = periksaBerkas({ ukuran: nilai.size, jenis: JENIS_DIIZINKAN[nama][0] }, nama, batasByte);
  if (galatUkuran) return { galat: galatUkuran };
  const isi = new Uint8Array(await nilai.arrayBuffer());
  const jenis = jenisDariMagic(isi.subarray(0, 8));
  const galat = periksaBerkas({ ukuran: isi.byteLength, jenis }, nama, batasByte);
  return galat || !jenis ? { galat: galat ?? undefined } : { berkas: { isi, jenis } };
}

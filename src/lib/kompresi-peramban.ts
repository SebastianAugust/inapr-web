// Kompresi gambar di peramban sebelum diunggah (DESIGN-SPEC bagian 3): sisi terpanjang <= 1600 px, kualitas JPEG
// diturunkan bertahap sampai sekitar 1 MB. PDF dan berkas yang tidak bisa dibaca sebagai gambar dikembalikan apa adanya.
// Hanya untuk kode klien (memakai createImageBitmap dan kanvas).
import { gantiEkstensi, kompresBertahap, perluKompresi, pilihLebihKecil, ukuranTarget } from "./kompresi";
import { TARGET_KOMPRESI_BYTE } from "./unggah";

function keBlob(kanvas: HTMLCanvasElement, tipe: string, kualitas?: number): Promise<Blob> {
  return new Promise((selesai, gagal) =>
    kanvas.toBlob((b) => (b ? selesai(b) : gagal(new Error("Gambar gagal diproses."))), tipe, kualitas),
  );
}

export async function kompresGambar(berkas: File, target: number = TARGET_KOMPRESI_BYTE): Promise<File> {
  if (berkas.type !== "image/jpeg" && berkas.type !== "image/png") return berkas;

  let bitmap: ImageBitmap;
  try {
    // Orientasi EXIF diterapkan supaya foto ponsel tidak miring setelah metadata hilang.
    bitmap = await createImageBitmap(berkas, { imageOrientation: "from-image" });
  } catch {
    return berkas; // bukan gambar yang valid; server akan menolaknya lewat magic bytes
  }

  try {
    if (!perluKompresi({ ukuran: berkas.size, lebar: bitmap.width, tinggi: bitmap.height }, target)) return berkas;
    const ukuran = ukuranTarget(bitmap.width, bitmap.height);
    const kanvas = document.createElement("canvas");
    kanvas.width = ukuran.lebar;
    kanvas.height = ukuran.tinggi;
    const ctx = kanvas.getContext("2d");
    if (!ctx) return berkas;
    ctx.imageSmoothingQuality = "high";

    // PNG kecil (mis. tangkapan layar) cukup diperkecil dan tetap PNG.
    if (berkas.type === "image/png") {
      ctx.drawImage(bitmap, 0, 0, ukuran.lebar, ukuran.tinggi);
      const png = await keBlob(kanvas, "image/png");
      if (png.size <= target) return pilihLebihKecil(berkas, new File([png], gantiEkstensi(berkas.name, "png"), { type: "image/png" }));
      ctx.clearRect(0, 0, ukuran.lebar, ukuran.tinggi);
    }

    // JPEG tidak punya transparansi: latar putih.
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, ukuran.lebar, ukuran.tinggi);
    ctx.drawImage(bitmap, 0, 0, ukuran.lebar, ukuran.tinggi);
    const { hasil } = await kompresBertahap((q) => keBlob(kanvas, "image/jpeg", q), target);
    return pilihLebihKecil(berkas, new File([hasil], gantiEkstensi(berkas.name, "jpg"), { type: "image/jpeg" }));
  } finally {
    bitmap.close();
  }
}

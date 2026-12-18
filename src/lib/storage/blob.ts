// Driver "blob": Vercel Blob (paket @vercel/blob), untuk hosting tanpa disk permanen. Semua berkas disimpan dengan
// akses PRIVATE di store private: URL blob tidak berguna tanpa token, dan tetap TIDAK PERNAH dikirim ke klien. Berkas
// diambil di server (get) lalu dialirkan oleh route aplikasi yang memeriksa hak akses (docs/log/KEPUTUSAN.md).
import "server-only";
import { BlobAccessError, BlobError, BlobNotFoundError, BlobServiceNotAvailable, BlobServiceRateLimited, BlobStoreNotFoundError, BlobStoreSuspendedError, del, get, head, put } from "@vercel/blob";
import { GalatPenyimpanan, pastikanKunci, type AliranBerkas, type PenyimpananBerkas } from "./jenis";

/** Terjemahkan galat SDK ke pesan yang jelas dan aman dicatat (tanpa token, tanpa URL berkas). */
function terjemahkan(e: unknown, aksi: string): GalatPenyimpanan {
  const nama = e instanceof Error ? e.name : "galat";
  if (e instanceof BlobAccessError) {
    return new GalatPenyimpanan(`Vercel Blob menolak ${aksi}: BLOB_READ_WRITE_TOKEN tidak berlaku untuk store ini, atau store bukan store private.`, nama);
  }
  if (e instanceof BlobStoreNotFoundError) return new GalatPenyimpanan(`Vercel Blob: store untuk BLOB_READ_WRITE_TOKEN tidak ditemukan (${aksi}).`, nama);
  if (e instanceof BlobStoreSuspendedError) return new GalatPenyimpanan(`Vercel Blob: store ditangguhkan (${aksi}).`, nama);
  if (e instanceof BlobServiceNotAvailable || e instanceof BlobServiceRateLimited) {
    return new GalatPenyimpanan(`Vercel Blob sementara tidak tersedia atau membatasi laju (${aksi}). Coba lagi.`, nama);
  }
  if (e instanceof BlobError) return new GalatPenyimpanan(`Vercel Blob gagal ${aksi}: ${e.message.replace(/https?:\/\/\S+/g, "[url]")}`, nama);
  return new GalatPenyimpanan(`Tidak bisa menghubungi Vercel Blob untuk ${aksi}.`, nama);
}

async function keBytes(aliran: ReadableStream<Uint8Array>): Promise<Uint8Array> {
  return new Uint8Array(await new Response(aliran).arrayBuffer());
}

export function buatPenyimpananBlob(token: string): PenyimpananBerkas {
  const dasar = { token } as const;

  async function ambil(kunci: string) {
    pastikanKunci(kunci);
    try {
      const r = await get(kunci, { ...dasar, access: "private", useCache: false });
      return r && r.statusCode === 200 ? r : null;
    } catch (e) {
      if (e instanceof BlobNotFoundError) return null;
      throw terjemahkan(e, "membaca berkas");
    }
  }

  return {
    driver: "blob",
    async simpan(kunci, isi, jenisKonten) {
      pastikanKunci(kunci);
      try {
        await put(kunci, Buffer.from(isi.buffer, isi.byteOffset, isi.byteLength), {
          ...dasar,
          access: "private",
          addRandomSuffix: false,
          allowOverwrite: false,
          contentType: jenisKonten,
          cacheControlMaxAge: 60,
        });
      } catch (e) {
        throw terjemahkan(e, "menyimpan berkas");
      }
    },
    async baca(kunci) {
      const r = await ambil(kunci);
      return r ? keBytes(r.stream) : null;
    },
    async bacaAliran(kunci): Promise<AliranBerkas | null> {
      const r = await ambil(kunci);
      return r ? { aliran: r.stream, ukuran: r.blob.size } : null;
    },
    async hapus(kunci) {
      pastikanKunci(kunci);
      try {
        await del(kunci, dasar);
      } catch (e) {
        if (e instanceof BlobNotFoundError) return;
        throw terjemahkan(e, "menghapus berkas");
      }
    },
    async ukuran(kunci) {
      pastikanKunci(kunci);
      try {
        return (await head(kunci, dasar)).size;
      } catch (e) {
        if (e instanceof BlobNotFoundError) return null;
        throw terjemahkan(e, "membaca info berkas");
      }
    },
  };
}

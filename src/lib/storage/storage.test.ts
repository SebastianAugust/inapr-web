import { mkdtemp, readdir, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const blobPalsu = vi.hoisted(() => ({ put: vi.fn(), get: vi.fn(), head: vi.fn(), del: vi.fn() }));
vi.mock("@vercel/blob", async (asli) => ({ ...(await asli<typeof import("@vercel/blob")>()), ...blobPalsu }));

const { BlobAccessError, BlobNotFoundError } = await import("@vercel/blob");
const { buatPenyimpananLokal } = await import("./lokal");
const { buatPenyimpananBlob } = await import("./blob");
const { intipAliran } = await import("./aliran");
const { batasKerasUnggah, batasTotalKiriman } = await import("./batas");
const { GalatPenyimpanan, penyimpanan } = await import("./index");

const KUNCI = `bukti/${"a".repeat(32)}.pdf`;
const isi = new TextEncoder().encode("%PDF-1.7 isi uji");

async function keTeks(a: ReadableStream<Uint8Array>) {
  return new Response(a).text();
}

describe("driver lokal", () => {
  let folder = "";
  beforeAll(async () => {
    folder = await mkdtemp(path.join(os.tmpdir(), "inapr-storage-"));
  });
  afterAll(() => rm(folder, { recursive: true, force: true }));

  it("simpan, baca, aliran, ukuran, hapus", async () => {
    const p = buatPenyimpananLokal(folder);
    await p.simpan(KUNCI, isi, "application/pdf");
    expect(await readdir(path.join(folder, "bukti"))).toHaveLength(1);
    expect(new TextDecoder().decode((await p.baca(KUNCI))!)).toBe("%PDF-1.7 isi uji");
    const a = await p.bacaAliran(KUNCI);
    expect(a?.ukuran).toBe(isi.byteLength);
    expect(await keTeks(a!.aliran)).toBe("%PDF-1.7 isi uji");
    expect(await p.ukuran(KUNCI)).toBe(isi.byteLength);
    await p.hapus(KUNCI);
    expect(await p.baca(KUNCI)).toBeNull();
    expect(await p.bacaAliran(KUNCI)).toBeNull();
    expect(await p.ukuran(KUNCI)).toBeNull();
    await expect(p.hapus(KUNCI)).resolves.toBeUndefined();
  });

  it("tidak pernah menimpa berkas yang sudah ada", async () => {
    const p = buatPenyimpananLokal(folder);
    const k = `foto/${"b".repeat(32)}.jpg`;
    await p.simpan(k, isi, "image/jpeg");
    await expect(p.simpan(k, isi, "image/jpeg")).rejects.toBeInstanceOf(GalatPenyimpanan);
  });

  it("menolak kunci di luar pola (termasuk path traversal)", async () => {
    const p = buatPenyimpananLokal(folder);
    for (const k of ["../rahasia.pdf", "bukti/../../x.pdf", "lain/" + "a".repeat(32) + ".pdf", "bukti/abc.pdf", "/bukti/" + "a".repeat(32) + ".pdf"]) {
      await expect(p.simpan(k, isi, "application/pdf")).rejects.toBeInstanceOf(GalatPenyimpanan);
      await expect(p.baca(k)).rejects.toBeInstanceOf(GalatPenyimpanan);
    }
  });
});

describe("intipAliran", () => {
  it("mengembalikan kepala dan aliran utuh dari potongan kecil", async () => {
    const potongan = ["%P", "DF", "-1.7", " sisa"];
    const asal = new ReadableStream<Uint8Array>({
      start(c) {
        for (const p of potongan) c.enqueue(new TextEncoder().encode(p));
        c.close();
      },
    });
    const { kepala, aliran } = await intipAliran(asal, 5);
    expect(new TextDecoder().decode(kepala)).toBe("%PDF-");
    expect(await keTeks(aliran)).toBe("%PDF-1.7 sisa");
  });

  it("berkas lebih pendek dari kepala", async () => {
    const asal = new Response("ab").body!;
    const { kepala, aliran } = await intipAliran(asal, 8);
    expect(kepala.byteLength).toBe(2);
    expect(await keTeks(aliran)).toBe("ab");
  });
});

describe("driver blob (SDK dipalsukan)", () => {
  afterEach(() => vi.clearAllMocks());

  it("simpan memakai akses private tanpa akhiran acak dan tanpa menimpa", async () => {
    blobPalsu.put.mockResolvedValue({});
    await buatPenyimpananBlob("vercel_blob_rw_toko_rahasia").simpan(KUNCI, isi, "application/pdf");
    const [kunci, , opsi] = blobPalsu.put.mock.calls[0]!;
    expect(kunci).toBe(KUNCI);
    expect(opsi).toMatchObject({ access: "private", addRandomSuffix: false, allowOverwrite: false, contentType: "application/pdf" });
  });

  it("token ditolak = GalatPenyimpanan yang menyebut BLOB_READ_WRITE_TOKEN tanpa nilai token", async () => {
    blobPalsu.put.mockRejectedValue(new BlobAccessError());
    const e = await buatPenyimpananBlob("vercel_blob_rw_toko_rahasia").simpan(KUNCI, isi, "application/pdf").catch((x: unknown) => x);
    expect(e).toBeInstanceOf(GalatPenyimpanan);
    expect((e as Error).message).toContain("BLOB_READ_WRITE_TOKEN");
    expect((e as Error).message).not.toContain("rahasia");
  });

  it("galat jaringan = pesan jelas, bukan crash", async () => {
    blobPalsu.get.mockRejectedValue(new TypeError("fetch failed"));
    await expect(buatPenyimpananBlob("t").baca(KUNCI)).rejects.toThrow(/Tidak bisa menghubungi Vercel Blob/);
  });

  it("tidak ada = null; ada = isi dari aliran", async () => {
    blobPalsu.get.mockResolvedValueOnce(null);
    expect(await buatPenyimpananBlob("t").baca(KUNCI)).toBeNull();
    blobPalsu.get.mockResolvedValueOnce({ statusCode: 200, stream: new Response(isi).body, blob: { size: isi.byteLength } });
    const a = await buatPenyimpananBlob("t").bacaAliran(KUNCI);
    expect(a?.ukuran).toBe(isi.byteLength);
    blobPalsu.head.mockRejectedValueOnce(new BlobNotFoundError());
    expect(await buatPenyimpananBlob("t").ukuran(KUNCI)).toBeNull();
    blobPalsu.del.mockRejectedValueOnce(new BlobNotFoundError());
    await expect(buatPenyimpananBlob("t").hapus(KUNCI)).resolves.toBeUndefined();
  });
});

describe("pemilihan driver dan batas unggah", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("lokal bawaan: 5 MB per berkas, tanpa batas total", () => {
    vi.stubEnv("STORAGE_DRIVER", "");
    vi.stubEnv("UPLOAD_MAKS_MB", "");
    expect(penyimpanan().driver).toBe("lokal");
    expect(batasKerasUnggah()).toBe(5 * 1024 * 1024);
    expect(batasTotalKiriman()).toBeNull();
  });

  it("blob: 4 MB per berkas, total kiriman di bawah batas body 4,5 MB", () => {
    vi.stubEnv("STORAGE_DRIVER", "blob");
    vi.stubEnv("UPLOAD_MAKS_MB", "");
    expect(batasKerasUnggah()).toBe(4 * 1024 * 1024);
    expect(batasTotalKiriman()).toBeLessThan(4_500_000);
    vi.stubEnv("UPLOAD_MAKS_MB", "10");
    expect(batasKerasUnggah()).toBeLessThanOrEqual(batasTotalKiriman()!);
    vi.stubEnv("UPLOAD_MAKS_MB", "2");
    expect(batasKerasUnggah()).toBe(2 * 1024 * 1024);
  });

  it("blob tanpa token = GalatPenyimpanan yang menyebut nama variabel", () => {
    vi.stubEnv("STORAGE_DRIVER", "blob");
    vi.stubEnv("BLOB_READ_WRITE_TOKEN", "");
    expect(() => penyimpanan()).toThrow(/BLOB_READ_WRITE_TOKEN/);
  });

  it("driver tidak dikenal = galat jelas", () => {
    vi.stubEnv("STORAGE_DRIVER", "s3");
    expect(() => penyimpanan()).toThrow(/STORAGE_DRIVER/);
  });
});

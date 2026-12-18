// Driver "lokal": berkas di folder UPLOAD_DIR (bawaan ./storage). Untuk pengembangan, e2e, dan hosting dengan disk
// permanen. Perilaku sama dengan sebelum abstraksi: flag wx (tidak menimpa), mode 0640, path selalu di dalam folder.
import "server-only";
import { createReadStream } from "node:fs";
import { mkdir, readFile, stat, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { Readable } from "node:stream";
import { GalatPenyimpanan, pastikanKunci, type AliranBerkas, type PenyimpananBerkas } from "./jenis";

function adaTidak(e: unknown): boolean {
  return typeof e === "object" && e !== null && "code" in e && (e as { code?: string }).code === "ENOENT";
}

export function buatPenyimpananLokal(folder: string): PenyimpananBerkas {
  const dasar = path.resolve(folder);

  function absolut(kunci: string): string {
    pastikanKunci(kunci);
    const penuh = path.resolve(dasar, kunci);
    if (!penuh.startsWith(dasar + path.sep)) throw new GalatPenyimpanan("Path berkas di luar folder unggahan.");
    return penuh;
  }

  return {
    driver: "lokal",
    async simpan(kunci, isi) {
      const penuh = absolut(kunci);
      await mkdir(path.dirname(penuh), { recursive: true });
      try {
        await writeFile(penuh, isi, { flag: "wx", mode: kunci.startsWith("publik/") ? 0o644 : 0o640 });
      } catch (e) {
        throw new GalatPenyimpanan(`Berkas gagal ditulis ke folder unggahan (${e instanceof Error ? (e as NodeJS.ErrnoException).code ?? e.message : "galat"}).`);
      }
    },
    async baca(kunci) {
      try {
        return new Uint8Array(await readFile(absolut(kunci)));
      } catch (e) {
        if (adaTidak(e)) return null;
        throw e;
      }
    },
    async bacaAliran(kunci): Promise<AliranBerkas | null> {
      const penuh = absolut(kunci);
      try {
        const s = await stat(penuh);
        if (!s.isFile()) return null;
        return { aliran: Readable.toWeb(createReadStream(penuh)) as ReadableStream<Uint8Array>, ukuran: s.size };
      } catch (e) {
        if (adaTidak(e)) return null;
        throw e;
      }
    },
    async hapus(kunci) {
      try {
        await unlink(absolut(kunci));
      } catch (e) {
        if (!adaTidak(e)) throw e;
      }
    },
    async ukuran(kunci) {
      try {
        const s = await stat(absolut(kunci));
        return s.isFile() ? s.size : null;
      } catch (e) {
        if (adaTidak(e)) return null;
        throw e;
      }
    },
  };
}

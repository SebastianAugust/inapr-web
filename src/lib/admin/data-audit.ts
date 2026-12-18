// Kueri log audit (B10): hanya baca, filter pelaku/kelompok aksi/rentang tanggal/teks, pagination server. Objek
// ("anggota:12") diterjemahkan ke nama yang bisa dibaca untuk baris di halaman itu saja.
import "server-only";
import { and, asc, count, desc, eq, gte, inArray, isNull, like, lt, or, type SQL } from "drizzle-orm";
import { connection } from "next/server";
import { getDb } from "@/db";
import { anggota, berita, kegiatan, logAudit, penggunaAdmin, publikasi } from "@/db/schema";
import { tambahHari } from "@/lib/domain/tanggal";
import { escapeLike } from "@/lib/publik/direktori";
import { nomorInvoice } from "./aturan";
import { aksiCocok, AWALAN_KELOMPOK, type KueriAudit } from "./audit-tampil";
import { waktuDariWib } from "./konten-aturan";

export type BarisAudit = {
  id: number;
  waktu: Date;
  pelaku: string | null;
  aksi: string;
  objek: string;
  detail: Record<string, unknown> | null;
};

function syaratAudit(k: KueriAudit): SQL | undefined {
  const s: Array<SQL | undefined> = [];
  if (k.kelompok !== "semua") s.push(or(...AWALAN_KELOMPOK[k.kelompok].map((a) => like(logAudit.aksi, `${escapeLike(a)}%`))));
  if (k.pelaku === "sistem") s.push(isNull(logAudit.pelakuId));
  else if (k.pelaku !== undefined) s.push(eq(logAudit.pelakuId, k.pelaku));
  if (k.dari) {
    const w = waktuDariWib(k.dari, "00:00");
    if (w) s.push(gte(logAudit.waktu, w));
  }
  if (k.sampai) {
    const w = waktuDariWib(tambahHari(k.sampai, 1), "00:00");
    if (w) s.push(lt(logAudit.waktu, w));
  }
  if (k.q) {
    const pola = `%${escapeLike(k.q)}%`;
    const kode = aksiCocok(k.q);
    s.push(or(like(penggunaAdmin.nama, pola), like(penggunaAdmin.email, pola), like(logAudit.objek, pola), ...(kode.length ? [inArray(logAudit.aksi, kode)] : [])));
  }
  return and(...s);
}

type Objek = { jenis: string; id: number };

function uraiObjek(objek: string | null): Objek | null {
  const m = objek ? /^([a-z_]+):(\d{1,10})$/.exec(objek) : null;
  return m ? { jenis: m[1]!, id: Number(m[2]) } : null;
}

/** Nama yang bisa dibaca untuk objek baris audit; konten yang sudah dihapus memakai judul di detail. */
async function namaObjek(baris: Array<{ objek: string | null; detail: Record<string, unknown> | null }>): Promise<string[]> {
  const db = getDb();
  const ids = (jenis: string) => [...new Set(baris.map((b) => uraiObjek(b.objek)).filter((o): o is Objek => o?.jenis === jenis).map((o) => o.id))];
  const peta = async (jenis: string, kueri: (id: number[]) => Promise<Array<{ id: number; nama: string }>>) => {
    const daftar = ids(jenis);
    return new Map((daftar.length ? await kueri(daftar) : []).map((r) => [`${jenis}:${r.id}`, r.nama]));
  };
  const [a, p, k, b, pub] = await Promise.all([
    peta("anggota", (id) => db.select({ id: anggota.id, nama: anggota.nama }).from(anggota).where(inArray(anggota.id, id))),
    peta("pengguna_admin", (id) => db.select({ id: penggunaAdmin.id, nama: penggunaAdmin.nama }).from(penggunaAdmin).where(inArray(penggunaAdmin.id, id))),
    peta("kegiatan", (id) => db.select({ id: kegiatan.id, nama: kegiatan.judul }).from(kegiatan).where(inArray(kegiatan.id, id))),
    peta("berita", (id) => db.select({ id: berita.id, nama: berita.judul }).from(berita).where(inArray(berita.id, id))),
    peta("publikasi", (id) => db.select({ id: publikasi.id, nama: publikasi.judul }).from(publikasi).where(inArray(publikasi.id, id))),
  ]);
  const semua = new Map([...a, ...p, ...k, ...b, ...pub]);
  return baris.map((x) => {
    const o = uraiObjek(x.objek);
    if (x.objek?.startsWith("pengaturan:")) return "Pengaturan";
    if (x.objek === "cron:pengingat") return "Anggota yang segera berakhir";
    if (!o) return "-";
    if (o.jenis === "pembayaran") return nomorInvoice(o.id);
    const nama = semua.get(`${o.jenis}:${o.id}`);
    if (nama) return nama;
    const judul = typeof x.detail?.judul === "string" ? x.detail.judul : null;
    return judul ?? "(sudah dihapus)";
  });
}

export async function daftarAudit(k: KueriAudit & { halaman: number; ukuran: number }): Promise<{ baris: BarisAudit[]; total: number }> {
  await connection();
  const db = getDb();
  const syarat = syaratAudit(k);
  const [mentah, [{ total } = { total: 0 }]] = await Promise.all([
    db
      .select({ id: logAudit.id, waktu: logAudit.waktu, pelaku: penggunaAdmin.nama, aksi: logAudit.aksi, objek: logAudit.objek, detail: logAudit.detail })
      .from(logAudit)
      .leftJoin(penggunaAdmin, eq(penggunaAdmin.id, logAudit.pelakuId))
      .where(syarat)
      .orderBy(desc(logAudit.waktu), desc(logAudit.id))
      .limit(k.ukuran)
      .offset((k.halaman - 1) * k.ukuran),
    db.select({ total: count() }).from(logAudit).leftJoin(penggunaAdmin, eq(penggunaAdmin.id, logAudit.pelakuId)).where(syarat),
  ]);
  const nama = await namaObjek(mentah);
  return { baris: mentah.map((b, i) => ({ ...b, objek: nama[i] ?? "-" })), total };
}

/** Pilihan filter pelaku: semua pengguna admin (termasuk nonaktif), urut nama. */
export async function daftarPelakuAudit(): Promise<Array<{ id: number; nama: string }>> {
  await connection();
  return getDb()
    .select({ id: penggunaAdmin.id, nama: penggunaAdmin.nama })
    .from(penggunaAdmin)
    .orderBy(asc(penggunaAdmin.nama), asc(penggunaAdmin.id));
}


"use server";

import { and, count, eq, gt } from "drizzle-orm";
import { getDb } from "@/db";
import { pesanKontak } from "@/db/schema";
import { hashIp, ipKlien } from "@/lib/ip";
import {
  dariFormData,
  galatPerField,
  JENDELA_BATAS_MENIT,
  masihDalamBatas,
  skemaPesanKontak,
  type HasilKontak,
  type PesanKontak,
} from "@/lib/publik/kontak";

/** Formulir kontak (G7): validasi zod, honeypot, batas laju per IP di database. */
export async function kirimPesanKontak(_sebelum: HasilKontak, fd: FormData): Promise<HasilKontak> {
  const mentah = dariFormData(fd);

  // Bot yang mengisi field tersembunyi mendapat jawaban "berhasil" tanpa apa pun disimpan.
  if (mentah.honeypot.trim() !== "") return { status: "terkirim" };

  const isian = { nama: mentah.nama, email: mentah.email, topik: mentah.topik, pesan: mentah.pesan };
  const hasil = skemaPesanKontak.safeParse(isian);
  if (!hasil.success) {
    return { status: "galat", pesan: "Periksa lagi isian yang ditandai.", galat: galatPerField(hasil.error), nilai: isian };
  }

  try {
    return await simpan(hasil.data, hashIp(await ipKlien(), "kontak"), isian);
  } catch (e) {
    console.error("[kontak] gagal menyimpan pesan:", e instanceof Error ? e.message : e);
    return { status: "galat", pesan: "Pesan belum terkirim karena gangguan di server. Coba lagi beberapa saat lagi.", nilai: isian };
  }
}

async function simpan(data: PesanKontak, ipHash: string, isian: Partial<Record<keyof PesanKontak, string>>): Promise<HasilKontak> {
  const db = getDb();
  const sejak = new Date(Date.now() - JENDELA_BATAS_MENIT * 60_000);
  const [terakhir] = await db
    .select({ n: count() })
    .from(pesanKontak)
    .where(and(eq(pesanKontak.ipHash, ipHash), gt(pesanKontak.dibuatPada, sejak)));
  if (!masihDalamBatas(terakhir?.n ?? 0)) {
    return {
      status: "galat",
      pesan: `Terlalu banyak pesan dalam waktu singkat. Coba lagi sekitar ${JENDELA_BATAS_MENIT} menit lagi.`,
      nilai: isian,
    };
  }

  await db.insert(pesanKontak).values({ ...data, ipHash });
  return { status: "terkirim" };
}

/**
 * Bentuk respons GET /api/public/* sesuai landing/docs/KONTRAK-DATA.md (murni; diuji di tests/api.unit.test.ts).
 *
 * Setiap item dibangun ulang field demi field (daftar putih), jadi kolom lain dari DB tidak mungkin ikut terkirim.
 * Item yang melanggar aturan wajib kontrak (mis. tema kosong, id/slug tidak valid) dibuang, sama seperti yang dilakukan landing.
 * Field opsional bertipe `string` (bukan `string | null`) di kontrak DIHILANGKAN bila kosong (lihat docs/API.md, "Deviasi").
 */
import { PUBLIC_ID_RE, SLUG_RE } from './normalize.ts'
import { line, outDate, outHttpUrl, outInt, outMultiline, outText } from './sanitize.ts'

export const LIMITS = {
  members: 2000,
  archives: 500,
  activities: 1000,
  news: 500,
  publications: 500,
} as const

type Raw = Record<string, unknown>
const isRecord = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v)

function mapItems<T>(rows: readonly unknown[], max: number, fn: (r: Raw) => T | null): T[] {
  const out: T[] = []
  for (const r of rows) {
    if (out.length >= max) break
    if (!isRecord(r)) continue
    const item = fn(r)
    if (item !== null) out.push(item)
  }
  return out
}

/** id publik: number bulat positif atau string `[A-Za-z0-9_-]{1,100}`. */
function publicId(v: unknown): number | string | null {
  if (typeof v === 'number') return Number.isSafeInteger(v) && v > 0 ? v : null
  if (typeof v === 'string' && PUBLIC_ID_RE.test(v)) return v
  return null
}

// ---------- anggota ----------

export type MemberOut = { nama: string; institusi: string }

export function toMembers(rows: readonly unknown[]): MemberOut[] {
  return mapItems(rows, LIMITS.members, (r) => {
    const nama = outText(r.nama, 200)
    if (!nama) return null
    return { nama, institusi: outText(r.institusi, 200) ?? '' }
  })
}

// ---------- arsip webinar ----------

export type ArchiveOut = {
  tanggal: string
  waktu: string | null
  penyaji: string | null
  institusi: string | null
  tema: string
  youtube_url: string | null
  materi_url: string | null
}

export function toArchives(rows: readonly unknown[]): ArchiveOut[] {
  return mapItems(rows, LIMITS.archives, (r) => {
    const tanggal = outDate(r.tanggal)
    const tema = outText(r.tema, 300)
    if (!tanggal || !tema) return null
    return {
      tanggal,
      waktu: outText(r.waktu, 40),
      penyaji: outText(r.penyaji, 200),
      institusi: outText(r.institusi, 200),
      tema,
      youtube_url: outHttpUrl(r.youtube_url),
      materi_url: outHttpUrl(r.materi_url),
    }
  })
}

// ---------- kegiatan ----------

export type ActivityOut = {
  id: number | string
  jenis?: string
  tanggal?: string
  tanggal_selesai?: string
  waktu: string | null
  tema: string
  penyaji: string | null
  institusi: string | null
  lokasi: string | null
  deskripsi: string | null
  youtube_url: string | null
  materi_url: string | null
  pendaftaran_dibuka: boolean
}

export function toActivity(r: unknown): ActivityOut | null {
  if (!isRecord(r)) return null
  const id = publicId(r.id)
  const tema = outText(r.tema, 300)
  if (id === null || !tema) return null
  const jenis = outText(r.jenis, 50)
  const tanggal = outDate(r.tanggal)
  const selesai = outDate(r.tanggal_selesai)
  return {
    id,
    ...(jenis ? { jenis } : {}),
    ...(tanggal ? { tanggal } : {}),
    ...(selesai ? { tanggal_selesai: selesai } : {}),
    waktu: outText(r.waktu, 40),
    tema,
    penyaji: outText(r.penyaji, 200),
    institusi: outText(r.institusi, 200),
    lokasi: outText(r.lokasi, 300),
    deskripsi: outMultiline(r.deskripsi, 5000),
    youtube_url: outHttpUrl(r.youtube_url),
    materi_url: outHttpUrl(r.materi_url),
    pendaftaran_dibuka: r.pendaftaran_dibuka === true || r.pendaftaran_dibuka === 1,
  }
}

export function toActivities(rows: readonly unknown[]): ActivityOut[] {
  return mapItems(rows, LIMITS.activities, toActivity)
}

// ---------- berita ----------

export type NewsOut = {
  slug: string
  judul: string
  ringkasan?: string
  tanggal: string
  penulis: string | null
  gambar_url: string | null
}
export type NewsDetailOut = NewsOut & { isi: string | null }

export function toNewsItem(r: unknown): NewsOut | null {
  if (!isRecord(r)) return null
  const slug = typeof r.slug === 'string' && SLUG_RE.test(r.slug) ? r.slug : null
  const judul = outText(r.judul, 200)
  const tanggal = outDate(r.tanggal)
  if (!slug || !judul || !tanggal) return null
  const ringkasan = outText(r.ringkasan, 500)
  return {
    slug,
    judul,
    ...(ringkasan ? { ringkasan } : {}),
    tanggal,
    penulis: outText(r.penulis, 200),
    gambar_url: outHttpUrl(r.gambar_url),
  }
}

export function toNews(rows: readonly unknown[]): NewsOut[] {
  return mapItems(rows, LIMITS.news, toNewsItem)
}

export function toNewsDetail(r: unknown): NewsDetailOut | null {
  const base = toNewsItem(r)
  if (!base || !isRecord(r)) return null
  return { ...base, isi: outMultiline(r.isi, 20000) }
}

// ---------- publikasi ----------

export type PublicationOut = {
  id: number | string
  judul: string
  penulis: string | null
  tahun: number | null
  jenis: 'Prosiding' | 'Jurnal' | 'Lainnya'
  sumber: string | null
  url: string | null
}

function publicationType(v: unknown): PublicationOut['jenis'] {
  const s = line(v).toLowerCase()
  if (s === 'prosiding') return 'Prosiding'
  if (s === 'jurnal') return 'Jurnal'
  return 'Lainnya'
}

export function toPublications(rows: readonly unknown[]): PublicationOut[] {
  return mapItems(rows, LIMITS.publications, (r) => {
    const id = publicId(r.id)
    const judul = outText(r.judul, 300)
    if (id === null || !judul) return null
    return {
      id,
      judul,
      penulis: outText(r.penulis, 300),
      tahun: outInt(r.tahun, 1900, 2100),
      jenis: publicationType(r.jenis),
      sumber: outText(r.sumber, 300),
      url: outHttpUrl(r.url),
    }
  })
}

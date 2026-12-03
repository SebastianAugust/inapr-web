/**
 * Nilai enum konten (murni, tanpa I/O): satu sumber untuk lib/* (MySQL), skema zod admin, dan komponen klien.
 */

/** Jenis kegiatan (kontrak: Conference / Webinar / lainnya -> Kegiatan). */
export const ACTIVITY_TYPES = ['Kegiatan', 'Webinar', 'Conference'] as const
export type ActivityType = (typeof ACTIVITY_TYPES)[number]

export const ATTENDANCE_STATUSES = ['Terdaftar', 'Hadir', 'Tidak Hadir'] as const
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number]

export const NEWS_STATUSES = ['Draft', 'Terbit'] as const
export type NewsStatus = (typeof NEWS_STATUSES)[number]

export const PUBLICATION_TYPES = ['Prosiding', 'Jurnal', 'Lainnya'] as const
export type PublicationType = (typeof PUBLICATION_TYPES)[number]

/** Batas panjang field konten (sama dengan kolom DB & KONTRAK-DATA). */
export const LIMITS = {
  activity: { tema: 300, penyaji: 200, institusi: 200, lokasi: 300, waktu: 40, deskripsi: 5000 },
  archive: { tema: 300, penyaji: 200, institusi: 200, waktu: 40 },
  news: { judul: 200, slug: 120, ringkasan: 500, isi: 20000, penulis: 200 },
  publication: { judul: 300, penulis: 300, sumber: 300, tahunMin: 1900, tahunMax: 2100 },
  url: 2000,
} as const

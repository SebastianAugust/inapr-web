/**
 * CSV untuk ekspor admin (murni; diuji di tests/admin.unit.test.ts).
 *
 * Perlindungan CSV/formula injection (OWASP): sel yang diawali `=`, `+`, `-`, `@`, tab, atau CR diberi awalan `'`
 * sehingga spreadsheet menampilkannya sebagai teks, bukan rumus. Pemeriksaan juga dilakukan setelah spasi awal
 * (beberapa aplikasi memangkas spasi sebelum mengevaluasi).
 * Sel di-quote bila memuat koma, kutip ganda, CR/LF, atau spasi di tepi. Baris dipisah CRLF (RFC 4180),
 * diawali BOM UTF-8 agar Excel membaca huruf non-ASCII dengan benar.
 */

export type CsvValue = string | number | boolean | null | undefined

const FORMULA_START = /^[\s]*[=+\-@\t\r]/
const NEEDS_QUOTE = /[",\r\n]|^\s|\s$/

export function csvSafeCell(value: CsvValue): string {
  if (value === null || value === undefined) return ''
  let s = typeof value === 'string' ? value : String(value)
  // Angka (number) aman; string apa pun yang tampak seperti rumus dinetralkan.
  if (typeof value === 'string' && FORMULA_START.test(s)) s = `'${s}`
  if (NEEDS_QUOTE.test(s)) s = `"${s.replace(/"/g, '""')}"`
  return s
}

export function toCsv(header: readonly string[], rows: readonly (readonly CsvValue[])[]): string {
  const lines = [header.map(csvSafeCell).join(',')]
  for (const row of rows) lines.push(row.map(csvSafeCell).join(','))
  return `﻿${lines.join('\r\n')}\r\n`
}

/**
 * Kolom ekspor anggota (urutan tetap; /api/admin/members/export). R14, keputusan pemilik proyek: email ikut diekspor
 * (seragam dengan ekspor peserta). TANPA member_id dan nomor_keanggotaan_lama.
 */
export const MEMBER_CSV_HEADER = ['nama', 'institusi', 'email', 'status', 'tahun'] as const

/** Kolom ekspor peserta kegiatan (urutan tetap; /api/admin/participants/export). */
export const PARTICIPANT_CSV_HEADER = ['nama', 'email', 'institusi', 'status_kehadiran', 'terdaftar'] as const

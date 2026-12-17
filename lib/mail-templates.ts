/**
 * Isi email (R15): teks biasa + HTML minimal, bahasa Indonesia. Murni (tanpa I/O), diuji di tests/mail.unit.test.ts.
 *
 * - Tanpa gambar, tanpa piksel pelacak, tanpa tautan pelacak, tanpa CSS/aset eksternal.
 * - SEMUA nilai dari pengguna (nama, alasan, Member ID) di-escape sebelum masuk HTML.
 * - Subjek tetap (tanpa nilai pengguna); tetap disaring `headerSafe` (CR/LF dan karakter kontrol dibuang).
 */

export type ComposedMail = { subjek: string; teks: string; html: string }

const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }

export function escapeHtml(value: string): string {
  return String(value).replace(/[&<>"']/g, (c) => HTML_ESCAPES[c])
}

/** Nilai untuk header email: CR/LF, NUL, dan karakter kontrol lain menjadi spasi; spasi dirapatkan; dipotong. */
export function headerSafe(value: string, max = 200): string {
  return String(value)
    .replace(/[\u0000-\u001f\u007f\u0085\u2028\u2029]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

/** Satu baris teks badan (nama, Member ID): karakter kontrol termasuk CR/LF menjadi spasi. */
function oneLine(value: string, max = 200): string {
  return headerSafe(value, max)
}

/** Teks multibaris (alasan): CRLF/CR dinormalkan ke LF; karakter kontrol lain dibuang. */
function multiLine(value: string, max = 1000): string {
  return String(value)
    .replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]+/g, ' ')
    .trim()
    .slice(0, max)
}

const FOOTER_TEKS = 'Email ini dikirim otomatis oleh sistem INAPR (Indonesian Association for Pattern Recognition).'

function htmlDocument(title: string, bodyHtml: string): string {
  return [
    '<!DOCTYPE html>',
    '<html lang="id">',
    '<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">',
    `<title>${escapeHtml(title)}</title></head>`,
    '<body style="font-family: Arial, Helvetica, sans-serif; line-height: 1.5; color: #1a1a1a;">',
    bodyHtml,
    `<p style="color: #555555; font-size: 12px;">${escapeHtml(FOOTER_TEKS)}</p>`,
    '</body>',
    '</html>',
  ].join('\n')
}

function paragraphsHtml(lines: string[]): string {
  return lines.map((l) => `<p>${l}</p>`).join('\n')
}

/** (a) Anggota disetujui: memuat Member ID. */
export function composeMemberApproved(nama: string, memberId: string): ComposedMail {
  const n = oneLine(nama) || 'Bapak/Ibu'
  const id = oneLine(memberId, 50)
  const subjek = headerSafe('Pendaftaran anggota INAPR disetujui')
  const teks = [
    `Yth. ${n},`,
    '',
    'Pendaftaran Anda sebagai anggota INAPR telah disetujui oleh pengurus.',
    '',
    `Member ID Anda: ${id}`,
    '',
    'Simpan Member ID ini untuk keperluan administrasi keanggotaan.',
    '',
    'Salam,',
    'Pengurus INAPR',
    '',
    '--',
    FOOTER_TEKS,
  ].join('\n')
  const html = htmlDocument(
    subjek,
    paragraphsHtml([
      `Yth. ${escapeHtml(n)},`,
      'Pendaftaran Anda sebagai anggota INAPR telah disetujui oleh pengurus.',
      `Member ID Anda: <strong>${escapeHtml(id)}</strong>`,
      'Simpan Member ID ini untuk keperluan administrasi keanggotaan.',
      'Salam,<br>Pengurus INAPR',
    ]),
  )
  return { subjek, teks, html }
}

/** (b) Pendaftaran ditolak: memuat alasan dari pengurus. */
export function composeMemberRejected(nama: string, alasan: string | null): ComposedMail {
  const n = oneLine(nama) || 'Bapak/Ibu'
  const a = alasan ? multiLine(alasan, 500) : ''
  const subjek = headerSafe('Pendaftaran anggota INAPR belum dapat disetujui')
  const teks = [
    `Yth. ${n},`,
    '',
    'Terima kasih atas pendaftaran Anda sebagai anggota INAPR. Mohon maaf, pendaftaran Anda belum dapat disetujui.',
    '',
    'Alasan dari pengurus:',
    a || '-',
    '',
    'Anda dapat mendaftar kembali setelah melengkapi persyaratan, atau menghubungi pengurus INAPR bila ada pertanyaan.',
    '',
    'Salam,',
    'Pengurus INAPR',
    '',
    '--',
    FOOTER_TEKS,
  ].join('\n')
  const html = htmlDocument(
    subjek,
    paragraphsHtml([
      `Yth. ${escapeHtml(n)},`,
      'Terima kasih atas pendaftaran Anda sebagai anggota INAPR. Mohon maaf, pendaftaran Anda belum dapat disetujui.',
      `Alasan dari pengurus:<br>${a ? escapeHtml(a).replace(/\n/g, '<br>') : '-'}`,
      'Anda dapat mendaftar kembali setelah melengkapi persyaratan, atau menghubungi pengurus INAPR bila ada pertanyaan.',
      'Salam,<br>Pengurus INAPR',
    ]),
  )
  return { subjek, teks, html }
}

/** (c) Reset kata sandi admin. `url` dibangun server dari APP_ORIGIN (bukan header Host). */
export function composePasswordReset(nama: string, url: string, menit: number): ComposedMail {
  const n = oneLine(nama) || 'Admin'
  const u = oneLine(url, 500)
  const subjek = headerSafe('Atur ulang kata sandi admin INAPR')
  const teks = [
    `Yth. ${n},`,
    '',
    'Ada permintaan untuk mengatur ulang kata sandi akun admin INAPR Anda. Buka tautan berikut untuk membuat kata sandi baru:',
    '',
    u,
    '',
    `Tautan berlaku ${menit} menit dan hanya bisa dipakai sekali. Setelah kata sandi diganti, semua sesi akun Anda dicabut.`,
    '',
    'Bila Anda tidak meminta ini, abaikan email ini; kata sandi Anda tidak berubah.',
    '',
    '--',
    FOOTER_TEKS,
  ].join('\n')
  const html = htmlDocument(
    subjek,
    paragraphsHtml([
      `Yth. ${escapeHtml(n)},`,
      'Ada permintaan untuk mengatur ulang kata sandi akun admin INAPR Anda. Buka tautan berikut untuk membuat kata sandi baru:',
      `<a href="${escapeHtml(u)}">${escapeHtml(u)}</a>`,
      `Tautan berlaku ${menit} menit dan hanya bisa dipakai sekali. Setelah kata sandi diganti, semua sesi akun Anda dicabut.`,
      'Bila Anda tidak meminta ini, abaikan email ini; kata sandi Anda tidak berubah.',
    ]),
  )
  return { subjek, teks, html }
}

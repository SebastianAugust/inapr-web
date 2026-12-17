// Tes unit murni (tanpa database). Jalankan: npm run test:unit
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'

import {
  charLength,
  cleanMultiline,
  cleanText,
  escapeLike,
  InvalidInput,
  isHttpUrl,
  isValidDate,
  isValidEmail,
  normalizeEmail,
  parseRowId,
  slugify,
} from '../lib/normalize.ts'
import {
  canTransitionInvoice,
  currentYearWIB,
  formatNumberPattern,
  parseAmount,
  todayWIB,
  validatePattern,
  type InvoiceStatus,
} from '../lib/rules.ts'
import { normalizeRegistration } from '../lib/registrations.ts'
import { normalizeParticipant } from '../lib/webinar_registrations.ts'

const ch = (code: number) => String.fromCharCode(code)

describe('pola nomor (member / invoice)', () => {
  test('format dengan padding 3 digit', () => {
    assert.equal(formatNumberPattern('INAPR-[TAHUN]-[NOMOR]', 2026, 1), 'INAPR-2026-001')
    assert.equal(formatNumberPattern('INAPR-[TAHUN]-[NOMOR]', 2026, 42), 'INAPR-2026-042')
    assert.equal(formatNumberPattern('INV-[TAHUN]-[NOMOR]', 2027, 999), 'INV-2027-999')
  })
  test('angka lebih dari 3 digit tidak dipotong', () => {
    assert.equal(formatNumberPattern('INV-[TAHUN]-[NOMOR]', 2026, 1234), 'INV-2026-1234')
  })
  test('pola tanpa [TAHUN] dan padding khusus', () => {
    assert.equal(formatNumberPattern('M/[NOMOR]', 2026, 7), 'M/007')
    assert.equal(formatNumberPattern('M-[NOMOR]', 2026, 7, 5), 'M-00007')
  })
  test('tanpa fallback: input tidak valid melempar', () => {
    assert.throws(() => formatNumberPattern('INAPR-[TAHUN]', 2026, 1))
    assert.throws(() => formatNumberPattern('INAPR-[TAHUN]-[NOMOR]', 2026, 0))
    assert.throws(() => formatNumberPattern('INAPR-[TAHUN]-[NOMOR]', 2026, 1.5))
    assert.throws(() => formatNumberPattern('INAPR-[TAHUN]-[NOMOR]', 26, 1))
  })
  test('validatePattern', () => {
    assert.equal(validatePattern('INAPR-[TAHUN]-[NOMOR]'), true)
    assert.equal(validatePattern('[NOMOR]'), true)
    assert.equal(validatePattern('INV/[TAHUN]/[NOMOR]'), true)
    assert.equal(validatePattern('INAPR-[TAHUN]'), false) // tanpa [NOMOR]
    assert.equal(validatePattern('[NOMOR]-[NOMOR]'), false) // dua [NOMOR]
    assert.equal(validatePattern('[TAHUN][TAHUN][NOMOR]'), false)
    assert.equal(validatePattern('X-[BULAN]-[NOMOR]'), false) // token tak dikenal
    assert.equal(validatePattern('X [NOMOR]'), false) // spasi
    assert.equal(validatePattern("X'--[NOMOR]"), false)
    assert.equal(validatePattern(''), false)
    assert.equal(validatePattern('A'.repeat(95) + '[NOMOR]'), false) // > 100
    assert.equal(validatePattern(123), false)
  })
  test('tahun WIB (UTC+7)', () => {
    assert.equal(currentYearWIB(new Date('2026-12-31T16:59:59Z')), 2026)
    assert.equal(currentYearWIB(new Date('2026-12-31T17:00:00Z')), 2027)
    assert.equal(todayWIB(new Date('2026-12-02T18:00:00Z')), '2026-12-03')
  })
})

describe('normalisasi input', () => {
  test('cleanText: pangkas, spasi tunggal, buang kontrol', () => {
    assert.equal(cleanText('  Dr.   Contoh \t Satu  '), 'Dr. Contoh Satu')
    assert.equal(cleanText(`A${ch(0)}B${ch(0x200b)}C${ch(0x202e)}D`), 'ABCD')
    assert.equal(cleanText(`baris1\nbaris2\r\nbaris3`), 'baris1 baris2 baris3')
    assert.equal(cleanText(`nbsp${ch(0xa0)}${ch(0xa0)}x`), 'nbsp x')
  })
  test('cleanMultiline: pertahankan paragraf', () => {
    assert.equal(cleanMultiline('  a  b \r\n\r\n\r\n\r\nc\t\td  '), 'a b\n\nc d')
    assert.equal(cleanMultiline(`x${ch(7)}y`), 'xy')
  })
  test('email dinormalisasi huruf kecil dan divalidasi', () => {
    assert.equal(normalizeEmail('  Contoh@Institusi.AC.ID '), 'contoh@institusi.ac.id')
    assert.equal(isValidEmail('contoh@institusi.ac.id'), true)
    assert.equal(isValidEmail('a+b@c.co'), true)
    for (const bad of ['', 'contoh', 'a@b', '@b.co', 'a b@c.co', 'a@-b.co', `${'a'.repeat(65)}@b.co`, `a@${'b'.repeat(250)}.co`]) {
      assert.equal(isValidEmail(bad), false, bad)
    }
  })
  test('URL hanya http(s)', () => {
    assert.equal(isHttpUrl('https://example.org/x?y=1'), true)
    assert.equal(isHttpUrl('http://example.org'), true)
    for (const bad of ['javascript:alert(1)', 'data:text/html,x', '/relatif', 'ftp://x.org', 'https://', 'https://a.org/ b', '']) {
      assert.equal(isHttpUrl(bad), false, bad)
    }
    assert.equal(isHttpUrl(`https://a.org/${'x'.repeat(2000)}`), false)
  })
  test('escape LIKE: % _ \\', () => {
    assert.equal(escapeLike('50%'), '50\\%')
    assert.equal(escapeLike('a_b'), 'a\\_b')
    assert.equal(escapeLike('c\\d'), 'c\\\\d')
    assert.equal(escapeLike('%_\\'), '\\%\\_\\\\')
    assert.equal(escapeLike("biasa' OR 1=1"), "biasa' OR 1=1") // kutip tidak disentuh: nilai lewat parameter
  })
  test('slugify', () => {
    assert.equal(slugify('Rapat Anggota 2026!'), 'rapat-anggota-2026')
    assert.equal(slugify(`Caf${ch(0xe9)} --  ${ch(0xdc)}ber`), 'cafe-uber')
    assert.equal(slugify('---'), '')
    assert.equal(slugify('a'.repeat(200)).length, 120)
    assert.match(slugify('Judul <script>alert(1)</script>'), /^[a-z0-9-]+$/)
  })
  test('tanggal, id baris, panjang karakter', () => {
    assert.equal(isValidDate('2026-02-28'), true)
    assert.equal(isValidDate('2026-02-29'), false)
    assert.equal(isValidDate('2026-2-1'), false)
    assert.equal(parseRowId('12'), 12)
    assert.equal(parseRowId(12), 12)
    for (const bad of ['0', '-1', '1.5', "1' OR 1=1", '', '01', 0, -3, 1.2, '99999999999']) {
      assert.equal(parseRowId(bad), null, String(bad))
    }
    assert.equal(charLength(`a${String.fromCodePoint(0x1f600)}b`), 3)
  })
})

describe('normalisasi pendaftaran', () => {
  const now = new Date('2026-12-03T05:00:00Z')
  const base = {
    nama: '  Contoh   Satu,  M.Kom. ',
    email: ' Contoh@Institusi.AC.ID ',
    institusi: ' Institut   Teknologi Contoh ',
    tahun_daftar: 2026,
    bukti_bayar: 'https://example.org/bukti/1',
    persetujuan_privasi: true,
  }
  test('rapikan dan huruf kecil', () => {
    assert.deepEqual(normalizeRegistration(base, now), {
      nama: 'Contoh Satu, M.Kom.',
      email: 'contoh@institusi.ac.id',
      institusi: 'Institut Teknologi Contoh',
      tahun_daftar: 2026,
      bukti_bayar: 'https://example.org/bukti/1',
      bukti_bayar_id: null,
    })
  })
  test('bukti_bayar_id (R16) opsional, 32 hex huruf kecil', () => {
    assert.equal(normalizeRegistration({ ...base, bukti_bayar_id: 'c'.repeat(32) }, now).bukti_bayar_id, 'c'.repeat(32))
    assert.throws(() => normalizeRegistration({ ...base, bukti_bayar_id: '../../x' }, now))
    assert.throws(() => normalizeRegistration({ ...base, bukti_bayar_id: 'C'.repeat(32) }, now))
  })
  test('bukti_bayar opsional', () => {
    assert.equal(normalizeRegistration({ ...base, bukti_bayar: undefined }, now).bukti_bayar, null)
    assert.equal(normalizeRegistration({ ...base, bukti_bayar: '  ' }, now).bukti_bayar, null)
  })
  const field = (fn: () => unknown) => {
    try {
      fn()
    } catch (e) {
      assert.ok(e instanceof InvalidInput)
      return e.field
    }
    return null
  }
  test('ditolak dengan nama field', () => {
    assert.equal(field(() => normalizeRegistration({ ...base, persetujuan_privasi: false }, now)), 'persetujuan_privasi')
    assert.equal(field(() => normalizeRegistration({ ...base, persetujuan_privasi: 'true' }, now)), 'persetujuan_privasi')
    assert.equal(field(() => normalizeRegistration({ ...base, nama: 'A' }, now)), 'nama')
    assert.equal(field(() => normalizeRegistration({ ...base, nama: 'x'.repeat(201) }, now)), 'nama')
    assert.equal(field(() => normalizeRegistration({ ...base, email: 'bukan-email' }, now)), 'email')
    assert.equal(field(() => normalizeRegistration({ ...base, email: { $ne: null } }, now)), 'email')
    assert.equal(field(() => normalizeRegistration({ ...base, tahun_daftar: 2025 }, now)), 'tahun_daftar')
    assert.equal(field(() => normalizeRegistration({ ...base, tahun_daftar: 2028 }, now)), 'tahun_daftar')
    assert.equal(field(() => normalizeRegistration({ ...base, bukti_bayar: 'javascript:alert(1)' }, now)), 'bukti_bayar')
    assert.equal(field(() => normalizeRegistration({ ...base, institusi: undefined }, now)), 'institusi')
    assert.equal(field(() => normalizeRegistration({ ...base, tahun_daftar: 2027 }, now)), null)
  })
  test('peserta kegiatan: institusi opsional', () => {
    assert.deepEqual(normalizeParticipant({ nama: ' Contoh  Dua ', email: 'Dua@X.org', persetujuan_privasi: true }), {
      nama: 'Contoh Dua',
      email: 'dua@x.org',
      institusi: null,
    })
    assert.throws(() => normalizeParticipant({ nama: 'Contoh', email: 'a@b.co', persetujuan_privasi: false }), InvalidInput)
  })
})

describe('transisi status invoice', () => {
  const all: InvoiceStatus[] = ['Pending', 'Paid', 'Failed']
  const allowed = new Set(['Pending>Paid', 'Pending>Failed', 'Failed>Pending', 'Failed>Paid'])
  test('pengurus', () => {
    for (const from of all) {
      for (const to of all) {
        assert.equal(canTransitionInvoice(from, to), allowed.has(`${from}>${to}`), `${from}>${to}`)
      }
    }
  })
  test('Paid hanya bisa dikoreksi superadmin', () => {
    assert.equal(canTransitionInvoice('Paid', 'Pending', { superadmin: true }), true)
    assert.equal(canTransitionInvoice('Paid', 'Failed', { superadmin: true }), true)
    assert.equal(canTransitionInvoice('Paid', 'Paid', { superadmin: true }), false)
  })
  test('jumlah uang', () => {
    assert.equal(parseAmount(150000), '150000.00')
    assert.equal(parseAmount('150000.5'), '150000.50')
    assert.equal(parseAmount('0012.30'), '12.30')
    assert.equal(parseAmount('9999999999.99'), '9999999999.99')
    for (const bad of [0, '0', '0.00', -1, '1.234', '1e5', 'abc', '', 1e21, Number.NaN, null, '10000000000']) {
      assert.equal(parseAmount(bad), null, String(bad))
    }
  })
})

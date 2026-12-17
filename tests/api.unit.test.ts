// Tes unit lapisan API publik (tanpa database, tanpa server). Jalankan: npm run test:unit
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'

import {
  clientIp,
  error,
  isAllowedOrigin,
  isJsonContentType,
  json,
  methodNotAllowed,
  normalizeIp,
  readJsonBody,
  CACHE_LIST,
} from '../lib/http.ts'
import { hashKey, SlidingWindowLimiter } from '../lib/rate-limit.ts'
import { isHoneypotFilled, isPublicId, isSlug, validateParticipant, validateRegistration } from '../lib/validation.ts'
import { outDate, outHttpUrl, outInt, outText, truncate } from '../lib/sanitize.ts'
import { toActivities, toArchives, toMembers, toNews, toNewsDetail, toPublications } from '../lib/public-contract.ts'
import { currentYearWIB } from '../lib/rules.ts'

const NOW = new Date('2026-06-15T05:00:00Z')
const YEAR = currentYearWIB(NOW)

const validReg = () => ({
  nama: 'Contoh  Satu,   M.Kom.',
  email: '  Contoh@Institusi.AC.ID ',
  institusi: 'Institut Teknologi Contoh',
  tahun_daftar: YEAR,
  bukti_bayar: 'https://example.org/bukti/123',
  persetujuan_privasi: true,
})

describe('validasi pendaftaran anggota (zod)', () => {
  test('valid: dirapikan, email huruf kecil, field tak dikenal dibuang', () => {
    const r = validateRegistration({ ...validReg(), member_id: 'X', status: 'Active', extra: 1 }, NOW)
    assert.equal(r.ok, true)
    if (!r.ok) return
    assert.equal(r.data.nama, 'Contoh Satu, M.Kom.')
    assert.equal(r.data.email, 'contoh@institusi.ac.id')
    assert.deepEqual(Object.keys(r.data).sort(), ['bukti_bayar', 'bukti_bayar_id', 'email', 'institusi', 'nama', 'persetujuan_privasi', 'tahun_daftar'])
  })
  test('karakter kontrol & zero-width dibuang', () => {
    const r = validateRegistration({ ...validReg(), nama: 'Con\u0000to​h\u0007 Satu' }, NOW)
    assert.equal(r.ok, true)
    if (r.ok) assert.equal(r.data.nama, 'Contoh Satu')
  })
  test('tahun berikutnya boleh; di luar rentang ditolak; string angka ditolak (tipe ketat)', () => {
    assert.equal(validateRegistration({ ...validReg(), tahun_daftar: YEAR + 1 }, NOW).ok, true)
    for (const t of [YEAR - 1, YEAR + 2, 1999, `${YEAR}`, YEAR + 0.5, null]) {
      const r = validateRegistration({ ...validReg(), tahun_daftar: t }, NOW)
      assert.equal(r.ok, false, String(t))
      if (!r.ok) assert.match(r.error, /tahun_daftar/)
    }
  })
  test('persetujuan_privasi wajib true', () => {
    for (const p of [false, 'true', 1, undefined, null]) {
      const body: Record<string, unknown> = { ...validReg(), persetujuan_privasi: p }
      if (p === undefined) delete body.persetujuan_privasi
      const r = validateRegistration(body, NOW)
      assert.equal(r.ok, false)
      if (!r.ok) assert.match(r.error, /privasi/)
    }
  })
  test('bukti_bayar hanya http(s) <= 2000; kosong/absen -> null', () => {
    for (const u of ['javascript:alert(1)', 'data:text/html,x', '/relatif', 'ftp://x.org/a', `https://x.org/${'a'.repeat(2000)}`, 5]) {
      assert.equal(validateRegistration({ ...validReg(), bukti_bayar: u }, NOW).ok, false, String(u).slice(0, 30))
    }
    const a = validateRegistration({ ...validReg(), bukti_bayar: '' }, NOW)
    assert.ok(a.ok && a.data.bukti_bayar === null)
    const b = validateRegistration({ ...validReg(), bukti_bayar: undefined }, NOW)
    assert.ok(b.ok && b.data.bukti_bayar === null)
  })
  test('nama/institusi 2-200, email valid <= 254', () => {
    assert.equal(validateRegistration({ ...validReg(), nama: ' a ' }, NOW).ok, false)
    assert.equal(validateRegistration({ ...validReg(), nama: 'x'.repeat(201) }, NOW).ok, false)
    assert.equal(validateRegistration({ ...validReg(), nama: 'x'.repeat(200) }, NOW).ok, true)
    assert.equal(validateRegistration({ ...validReg(), institusi: 'x' }, NOW).ok, false)
    for (const e of ['bukan-email', 'a@b', '@x.org', `${'a'.repeat(250)}@x.org`, 'a b@x.org', 123]) {
      const r = validateRegistration({ ...validReg(), email: e }, NOW)
      assert.equal(r.ok, false, String(e).slice(0, 20))
      if (!r.ok) assert.equal(r.error, 'email tidak valid')
    }
  })
  test('field wajib hilang -> pesan field pertama', () => {
    const r = validateRegistration({ persetujuan_privasi: true }, NOW)
    assert.ok(!r.ok && /nama/.test(r.error))
  })
  test('XSS disimpan sebagai teks apa adanya (tidak di-escape, tidak ditolak)', () => {
    const r = validateRegistration({ ...validReg(), nama: '<script>alert(1)</script>' }, NOW)
    assert.ok(r.ok && r.data.nama === '<script>alert(1)</script>')
  })
  test('pesan galat tidak menggemakan input', () => {
    const r = validateRegistration({ ...validReg(), email: 'rahasia-unik-xyz' }, NOW)
    assert.ok(!r.ok && !r.error.includes('rahasia-unik-xyz'))
  })
})

describe('validasi peserta kegiatan', () => {
  test('institusi opsional: kosong -> undefined; bila ada 2-200', () => {
    const a = validateParticipant({ nama: 'Contoh Dua', email: 'dua@x.org', persetujuan_privasi: true })
    assert.ok(a.ok && a.data.institusi === undefined)
    const b = validateParticipant({ nama: 'Contoh Dua', email: 'dua@x.org', institusi: '   ', persetujuan_privasi: true })
    assert.ok(b.ok && b.data.institusi === undefined)
    assert.equal(validateParticipant({ nama: 'Contoh Dua', email: 'dua@x.org', institusi: 'x', persetujuan_privasi: true }).ok, false)
    assert.equal(validateParticipant({ nama: 'Contoh Dua', email: 'dua@x.org', persetujuan_privasi: false }).ok, false)
  })
})

describe('honeypot & parameter dinamis', () => {
  test('honeypot', () => {
    assert.equal(isHoneypotFilled({}), false)
    assert.equal(isHoneypotFilled({ alamat_web: '' }), false)
    assert.equal(isHoneypotFilled({ alamat_web: '  ' }), false)
    assert.equal(isHoneypotFilled({ alamat_web: null }), false)
    assert.equal(isHoneypotFilled({ alamat_web: 'http://spam.example' }), true)
    assert.equal(isHoneypotFilled({ alamat_web: 1 }), true)
  })
  test('id/slug: pola sebelum query', () => {
    assert.equal(isPublicId('12'), true)
    assert.equal(isPublicId('2026-12-05_abc'), true)
    for (const bad of ["' OR 1=1 --", '"; DROP TABLE members; --', '', 'a'.repeat(101), '1 2', '../x']) assert.equal(isPublicId(bad), false)
    assert.equal(isSlug('rapat-anggota-2026'), true)
    for (const bad of ['Rapat', "x' OR '1'='1", 'a_b', 'a'.repeat(121)]) assert.equal(isSlug(bad), false)
  })
})

describe('sanitize (keluar)', () => {
  test('outText merapikan & memotong per code point', () => {
    assert.equal(outText('  a   b  ', 10), 'a b')
    assert.equal(outText('', 10), null)
    assert.equal(outText(5, 10), null)
    assert.equal(truncate('😀😀😀', 2), '😀😀')
  })
  test('outHttpUrl hanya http(s)', () => {
    assert.equal(outHttpUrl('https://x.org/a'), 'https://x.org/a')
    assert.equal(outHttpUrl('javascript:alert(1)'), null)
    assert.equal(outHttpUrl('data:text/html,x'), null)
    assert.equal(outHttpUrl('//x.org'), null)
  })
  test('outDate / outInt', () => {
    assert.equal(outDate('2026-02-30'), null)
    assert.equal(outDate('2026-12-01T10:00:00Z'), '2026-12-01')
    assert.equal(outDate(new Date('2026-12-01T00:00:00Z')), '2026-12-01')
    assert.equal(outInt(2019, 1900, 2100), 2019)
    assert.equal(outInt(1800, 1900, 2100), null)
  })
})

describe('bentuk respons GET (kontrak)', () => {
  test('anggota: hanya nama & institusi; kolom privat tidak ikut', () => {
    const out = toMembers([
      { nama: 'A', institusi: null, email: 'a@x.org', member_id: 'INAPR-1', nomor_keanggotaan_lama: '999' },
      { nama: '', institusi: 'X' },
      'bukan objek',
    ])
    assert.deepEqual(out, [{ nama: 'A', institusi: '' }])
  })
  test('arsip: tanggal & tema wajib; URL non-http(s) -> null', () => {
    const out = toArchives([
      { id: 9, tanggal: '2025-11-20', waktu: '16:00:00', penyaji: 'P', institusi: null, tema: 'T', youtube_url: 'javascript:x', materi_url: 'https://x.org/s.pdf' },
      { tanggal: '2025-02-31', tema: 'T' },
      { tanggal: '2025-01-01', tema: ' ' },
    ])
    assert.equal(out.length, 1)
    assert.deepEqual(Object.keys(out[0]).sort(), ['institusi', 'materi_url', 'penyaji', 'tanggal', 'tema', 'waktu', 'youtube_url'])
    assert.equal(out[0].youtube_url, null)
  })
  test('kegiatan: id pola, pendaftaran_dibuka boolean, tanggal kosong dihilangkan', () => {
    const out = toActivities([
      { id: 1, jenis: 'Conference', tanggal: null, tema: 'T', pendaftaran_dibuka: 1, terbit: 1, jumlah_peserta: 5 },
      { id: "' OR 1=1", tema: 'T' },
    ])
    assert.equal(out.length, 1)
    assert.equal(out[0].pendaftaran_dibuka, true)
    assert.equal('tanggal' in out[0], false)
    assert.equal('terbit' in out[0], false)
    assert.equal('jumlah_peserta' in out[0], false)
  })
  test('berita & publikasi', () => {
    const news = toNews([{ id: 1, slug: 'a-b', judul: 'J', ringkasan: null, tanggal: '2026-12-01', penulis: null, gambar_url: null, status: 'Terbit' }])
    assert.deepEqual(news, [{ slug: 'a-b', judul: 'J', tanggal: '2026-12-01', penulis: null, gambar_url: null }])
    const d = toNewsDetail({ slug: 'a-b', judul: 'J', tanggal: '2026-12-01', isi: '<b>x</b>\n\n\n\ny' })
    assert.equal(d?.isi, '<b>x</b>\n\ny')
    const pubs = toPublications([{ id: 1, judul: 'J', tahun: 1800, jenis: 'jurnal', url: 'ftp://x' }])
    assert.deepEqual(pubs, [{ id: 1, judul: 'J', penulis: null, tahun: null, jenis: 'Jurnal', sumber: null, url: null }])
  })
  test('batas jumlah item', () => {
    const many = Array.from({ length: 2100 }, (_, i) => ({ nama: `N${i}` }))
    assert.equal(toMembers(many).length, 2000)
  })
})

describe('rate limit (jendela geser)', () => {
  test('5/menit lalu 429 dengan Retry-After; pulih setelah jendela lewat', () => {
    const l = new SlidingWindowLimiter([{ limit: 5, windowMs: 60_000 }, { limit: 30, windowMs: 3_600_000 }], { cleanupMs: 0 })
    const t0 = 1_000_000
    for (let i = 0; i < 5; i++) assert.equal(l.hit('ip:a', t0 + i).ok, true)
    const r = l.hit('ip:a', t0 + 10)
    assert.equal(r.ok, false)
    if (!r.ok) assert.ok(r.retryAfterSec >= 59 && r.retryAfterSec <= 60)
    assert.equal(l.hit('ip:b', t0 + 10).ok, true, 'kunci lain tidak terpengaruh')
    assert.equal(l.hit('ip:a', t0 + 60_001).ok, true)
  })
  test('batas per jam', () => {
    const l = new SlidingWindowLimiter([{ limit: 5, windowMs: 60_000 }, { limit: 30, windowMs: 3_600_000 }], { cleanupMs: 0 })
    let t = 0
    let allowed = 0
    for (let i = 0; i < 60; i++) {
      t += 13_000 // 4-5 per menit
      if (l.hit('k', t).ok) allowed++
    }
    assert.equal(allowed, 30)
  })
  test('pembersihan & batas jumlah kunci', () => {
    const l = new SlidingWindowLimiter([{ limit: 3, windowMs: 1000 }], { cleanupMs: 0, maxKeys: 10 })
    for (let i = 0; i < 25; i++) l.hit(`k${i}`, 0)
    assert.ok(l.size <= 10)
    l.cleanup(5000)
    assert.equal(l.size, 0)
  })
  test('hash email stabil, bukan teks asli', () => {
    assert.equal(hashKey('a@x.org'), hashKey('a@x.org'))
    assert.ok(!hashKey('a@x.org').includes('a@x'))
  })
})

describe('http', () => {
  const post = (body: BodyInit | null, headers: Record<string, string> = {}) =>
    new Request('http://localhost/api/public/registrations', { method: 'POST', body, headers, duplex: 'half' } as RequestInit)

  test('Content-Type', () => {
    assert.equal(isJsonContentType('application/json'), true)
    assert.equal(isJsonContentType('application/json; charset=utf-8'), true)
    assert.equal(isJsonContentType('Application/JSON;charset="UTF-8"'), true)
    assert.equal(isJsonContentType('application/json; charset=latin1'), false)
    assert.equal(isJsonContentType('text/plain'), false)
    assert.equal(isJsonContentType('application/x-www-form-urlencoded'), false)
    assert.equal(isJsonContentType(null), false)
  })
  test('readJsonBody: 415 / 413 / 400 / objek', async () => {
    assert.equal((await readJsonBody(post('{}', { 'content-type': 'text/plain' }))).ok, false)
    const r415 = await readJsonBody(post('{}', { 'content-type': 'text/plain' }))
    assert.ok(!r415.ok && r415.status === 415)
    const big = JSON.stringify({ nama: 'x'.repeat(11 * 1024) })
    const r413 = await readJsonBody(post(big, { 'content-type': 'application/json' }))
    assert.ok(!r413.ok && r413.status === 413)
    const bad = await readJsonBody(post('{"a":', { 'content-type': 'application/json' }))
    assert.ok(!bad.ok && bad.status === 400)
    const arr = await readJsonBody(post('[1,2]', { 'content-type': 'application/json' }))
    assert.ok(!arr.ok && arr.status === 400)
    const empty = await readJsonBody(post('', { 'content-type': 'application/json' }))
    assert.ok(!empty.ok && empty.status === 400)
    const okr = await readJsonBody(post('{"a":1}', { 'content-type': 'application/json' }))
    assert.ok(okr.ok && okr.value.a === 1)
  })
  test('readJsonBody streaming: berhenti tanpa membaca semua chunk', async () => {
    let pulled = 0
    const stream = new ReadableStream<Uint8Array>({
      pull(c) {
        pulled++
        if (pulled > 1000) c.close()
        else c.enqueue(new Uint8Array(1024).fill(32))
      },
    })
    const r = await readJsonBody(post(stream, { 'content-type': 'application/json' }))
    assert.ok(!r.ok && r.status === 413)
    assert.ok(pulled < 20, `chunk dibaca: ${pulled}`)
  })
  test('asal: Sec-Fetch-Site / Origin / Host / APP_ORIGIN', () => {
    const req = (h: Record<string, string>) => new Request('http://localhost:3000/x', { method: 'POST', headers: h })
    assert.equal(isAllowedOrigin(req({ 'sec-fetch-site': 'same-origin' }), undefined), true)
    assert.equal(isAllowedOrigin(req({ 'sec-fetch-site': 'none' }), undefined), true)
    assert.equal(isAllowedOrigin(req({ 'sec-fetch-site': 'cross-site', origin: 'https://evil.example' }), undefined), false)
    assert.equal(isAllowedOrigin(req({ origin: 'https://evil.example', host: 'inapr.org' }), undefined), false)
    assert.equal(isAllowedOrigin(req({ origin: 'https://inapr.org', host: 'inapr.org' }), undefined), true)
    assert.equal(isAllowedOrigin(req({ origin: 'https://www.inapr.org', host: '127.0.0.1:3000' }), 'https://inapr.org,https://www.inapr.org'), true)
    assert.equal(isAllowedOrigin(req({ origin: 'null' }), undefined), false)
    assert.equal(isAllowedOrigin(req({}), undefined), false)
  })
  test('IP klien: entri paling kanan X-Forwarded-For (TRUST_PROXY_HOPS)', () => {
    const req = (h: Record<string, string>) => new Request('http://localhost/x', { headers: h })
    assert.equal(clientIp(req({ 'x-forwarded-for': '6.6.6.6, 203.0.113.7' }), {}), '203.0.113.7')
    assert.equal(clientIp(req({ 'x-forwarded-for': '6.6.6.6, 203.0.113.7, 10.0.0.1' }), { TRUST_PROXY_HOPS: '2' }), '203.0.113.7')
    assert.equal(clientIp(req({ 'x-real-ip': '6.6.6.6', 'x-forwarded-for': '203.0.113.7' }), {}), '203.0.113.7')
    assert.equal(clientIp(req({ 'x-real-ip': '198.51.100.2' }), { CLIENT_IP_HEADER: 'x-real-ip' }), '198.51.100.2')
    assert.equal(clientIp(req({ 'x-forwarded-for': '<script>' }), {}), 'unknown')
    assert.equal(clientIp(req({}), {}), 'unknown')
    assert.equal(normalizeIp('::ffff:127.0.0.1'), '127.0.0.1')
    assert.equal(normalizeIp('[2001:db8::1]:443'), '2001:db8::1')
    assert.equal(normalizeIp('203.0.113.7:5555'), '203.0.113.7')
  })
  test('json/error/405: JSON utf-8, noindex, tanpa Set-Cookie & CORS', async () => {
    const a = json({ items: [] }, { cache: CACHE_LIST })
    assert.equal(a.headers.get('content-type'), 'application/json; charset=utf-8')
    assert.equal(a.headers.get('cache-control'), CACHE_LIST)
    assert.equal(a.headers.get('x-robots-tag'), 'noindex')
    const e = error(400, 'x')
    assert.deepEqual(await e.json(), { ok: false, error: 'x' })
    assert.equal(e.headers.get('cache-control'), 'no-store')
    const m = methodNotAllowed(['GET', 'HEAD', 'OPTIONS'])
    assert.equal(m.status, 405)
    assert.equal(m.headers.get('allow'), 'GET, HEAD, OPTIONS')
    for (const r of [a, e, m]) {
      assert.equal(r.headers.get('set-cookie'), null)
      assert.equal(r.headers.get('access-control-allow-origin'), null)
    }
  })
})

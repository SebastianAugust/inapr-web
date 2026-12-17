// Tes unit unggah bukti bayar R16 (tanpa DB, tanpa server). Jalankan: npm run test:unit
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  detectUploadType,
  formatFileSize,
  isUploadId,
  MAX_UPLOAD_BYTES,
  MULTIPART_OVERHEAD_BYTES,
  parseContentDisposition,
  parseMultipartBoundary,
  parseSingleFileMultipart,
  readLimitedBody,
  safeDownloadName,
  uploadConfigFromEnv,
  uploadRelPath,
  UPLOAD_REL_PATH_RE,
} from '../lib/upload-core.ts'
import { UPLOAD_IP_RULES } from '../lib/rate-limit.ts'
import { SlidingWindowLimiter } from '../lib/rate-limit.ts'
import { validateRegistration } from '../lib/validation.ts'
import { currentYearWIB } from '../lib/rules.ts'
import {
  buildMultipart,
  EXE_STUB,
  fileForm,
  HTML_DOC,
  makeBigPng,
  makeJpeg,
  makePdf,
  makePng,
  PNG_HTML_POLYGLOT,
  PNG_WITH_SCRIPT,
} from './helpers/upload-fixtures.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const src = (rel: string) => readFileSync(path.join(ROOT, rel), 'utf8')

function parse(form: { body: Buffer; boundary: string }) {
  return parseSingleFileMultipart(form.body, form.boundary)
}

describe('R16 multipart', () => {
  test('boundary: hanya multipart/form-data dengan boundary sah', () => {
    assert.equal(parseMultipartBoundary('multipart/form-data; boundary=----abc123'), '----abc123')
    assert.equal(parseMultipartBoundary('multipart/form-data; boundary="a b:c"'), 'a b:c')
    assert.equal(parseMultipartBoundary('Multipart/Form-Data;boundary=x'), 'x')
    for (const bad of [
      null,
      '',
      'application/json',
      'multipart/form-data',
      'multipart/mixed; boundary=x',
      'multipart/form-data; boundary=',
      `multipart/form-data; boundary=${'x'.repeat(71)}`,
      'multipart/form-data; boundary=a; boundary=b',
      'multipart/form-data; boundary="ends with space "',
      'multipart/form-data; boundary=a\r\nb',
    ]) {
      assert.equal(parseMultipartBoundary(bad), null, String(bad))
    }
  })

  test('satu berkas sah -> data apa adanya; Content-Type klien diabaikan', () => {
    const png = makePng()
    const r = parse(fileForm(png, { contentType: 'application/x-msdownload' }))
    assert.equal(r.ok, true)
    if (r.ok) assert.ok(r.data.equals(png))
  })

  test('nama berkas jahat (../, NUL, kutip, sangat panjang, HTML) tidak dipakai dan tidak mematahkan parser', () => {
    for (const filename of [
      '../../etc/passwd',
      '..\\..\\windows\\win.ini',
      'a\0b.png',
      'x\\".png; name=\\"lain',
      '<img src=x onerror=alert(1)>.png',
      'a'.repeat(5000) + '.png',
    ]) {
      const r = parse(fileForm(makePng(), { filename }))
      assert.equal(r.ok, true, filename.slice(0, 30))
    }
    const cd = parseContentDisposition('form-data; name="berkas"; filename="a;b\\"c.png"')
    assert.deepEqual(cd, { name: 'berkas', hasFilename: true })
    assert.deepEqual(parseContentDisposition("form-data; name=berkas; filename*=UTF-8''%E2%80%AE.png"), { name: 'berkas', hasFilename: true })
  })

  test('banyak berkas / kolom lain / nama kolom salah / bukan berkas / kosong -> 400', () => {
    const png = makePng()
    const two = buildMultipart([
      { name: 'berkas', filename: 'a.png', contentType: 'image/png', data: png },
      { name: 'berkas', filename: 'b.png', contentType: 'image/png', data: png },
    ])
    const r2 = parse(two)
    assert.equal(r2.ok, false)
    if (!r2.ok) assert.equal(r2.status, 400)

    const extra = buildMultipart([
      { name: 'berkas', filename: 'a.png', data: png },
      { name: 'catatan', data: 'halo' },
    ])
    assert.equal(parse(extra).ok, false)

    const wrongName = buildMultipart([{ name: 'file', filename: 'a.png', data: png }])
    assert.equal(parse(wrongName).ok, false)

    const notFile = buildMultipart([{ name: 'berkas', data: 'teks biasa' }])
    assert.equal(parse(notFile).ok, false)

    const empty = buildMultipart([{ name: 'berkas', filename: 'a.png', data: Buffer.alloc(0) }])
    const re = parse(empty)
    assert.equal(re.ok, false)
    if (!re.ok) assert.equal(re.status, 400)

    const many = buildMultipart(Array.from({ length: 20 }, (_, i) => ({ name: `k${i}`, data: 'x' })))
    assert.equal(parse(many).ok, false)
  })

  test('badan rusak: tanpa pembatas, tidak ditutup, header tanpa Content-Disposition -> 400', () => {
    assert.equal(parseSingleFileMultipart(Buffer.from('halo'), 'abc').ok, false)
    assert.equal(parseSingleFileMultipart(Buffer.from('--abc\r\nContent-Disposition: form-data; name="berkas"; filename="a"\r\n\r\ndata'), 'abc').ok, false)
    assert.equal(parseSingleFileMultipart(Buffer.from('--abc\r\nX-Foo: 1\r\n\r\ndata\r\n--abc--\r\n'), 'abc').ok, false)
    assert.equal(parseSingleFileMultipart(Buffer.from('--abc\r\nrusak\r\n\r\ndata\r\n--abc--\r\n'), 'abc').ok, false)
  })

  test('berkas > 2 MB -> 413', () => {
    const big = makeBigPng(MAX_UPLOAD_BYTES + 10)
    const r = parse(fileForm(big))
    assert.equal(r.ok, false)
    if (!r.ok) assert.equal(r.status, 413)
    const ok = parse(fileForm(makeBigPng(MAX_UPLOAD_BYTES - 100)))
    assert.equal(ok.ok, true)
  })

  test('readLimitedBody: Content-Length berlebih 413 tanpa membaca; aliran berlebih dihentikan 413', async () => {
    const lim = MAX_UPLOAD_BYTES + MULTIPART_OVERHEAD_BYTES
    let pulled = 0
    const endless = new ReadableStream<Uint8Array>({
      pull(c) {
        pulled++
        c.enqueue(new Uint8Array(64 * 1024))
      },
    })
    const req1 = new Request('http://x/', {
      method: 'POST',
      body: endless,
      headers: { 'content-length': String(lim + 1) },
      duplex: 'half',
    } as RequestInit)
    const r1 = await readLimitedBody(req1, lim)
    assert.equal(r1.ok, false)
    if (!r1.ok) assert.equal(r1.status, 413)
    assert.ok(pulled <= 2, `tidak membaca badan (pull=${pulled})`)

    pulled = 0
    const endless2 = new ReadableStream<Uint8Array>({
      pull(c) {
        pulled++
        c.enqueue(new Uint8Array(64 * 1024))
      },
    })
    const req2 = new Request('http://x/', { method: 'POST', body: endless2, duplex: 'half' } as RequestInit)
    const r2 = await readLimitedBody(req2, lim)
    assert.equal(r2.ok, false)
    if (!r2.ok) assert.equal(r2.status, 413)
    assert.ok(pulled * 64 * 1024 <= lim + 4 * 64 * 1024, `berhenti dekat batas (pull=${pulled})`)

    const small = new Request('http://x/', { method: 'POST', body: 'abc' })
    const r3 = await readLimitedBody(small, lim)
    assert.equal(r3.ok, true)
  })
})

describe('R16 deteksi jenis (magic bytes)', () => {
  test('PNG, JPEG, PDF sah diterima dengan mime hasil deteksi', () => {
    assert.deepEqual(detectUploadType(makePng()), { ok: true, mime: 'image/png' })
    assert.deepEqual(detectUploadType(makeJpeg()), { ok: true, mime: 'image/jpeg' })
    assert.deepEqual(detectUploadType(makePdf()), { ok: true, mime: 'application/pdf' })
    // JPEG dengan data ekor setelah EOI (foto ponsel tertentu) tetap diterima.
    assert.equal(detectUploadType(Buffer.concat([makeJpeg(), Buffer.from('SEFT trailer data')])).ok, true)
  })

  test('ekstensi/mime palsu: teks, HTML, EXE, GIF, SVG, ZIP -> 415', () => {
    for (const [label, data] of [
      ['teks', Buffer.from('hanya teks biasa, bukan gambar')],
      ['html', HTML_DOC],
      ['exe', EXE_STUB],
      ['gif', Buffer.from('GIF89a\x01\x00\x01\x00\x00\x00\x00;', 'latin1')],
      ['svg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')],
      ['zip', Buffer.from('PK\x03\x04rest-of-zip', 'latin1')],
      ['bom-html', Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), HTML_DOC])],
    ] as const) {
      const r = detectUploadType(data)
      assert.equal(r.ok, false, label)
      if (!r.ok) assert.equal(r.status, 415, label)
    }
  })

  test('polyglot sederhana: tanda tangan PNG + HTML, PNG berisi <script>, JPEG berisi HTML -> 415', () => {
    for (const data of [
      PNG_HTML_POLYGLOT,
      PNG_WITH_SCRIPT,
      Buffer.concat([makeJpeg(), HTML_DOC]),
      Buffer.concat([makePng(), HTML_DOC]), // data setelah IEND
    ]) {
      const r = detectUploadType(data)
      assert.equal(r.ok, false)
      if (!r.ok) assert.equal(r.status, 415)
    }
  })

  test('PDF berbahaya: /JavaScript, /JS, /Launch, /EmbeddedFile, nama ter-escape #xx; PDF tanpa %%EOF -> 415', () => {
    for (const extra of [
      '<< /S /JavaScript /JS (app.alert(1)) >>',
      '<< /JS(app.alert(1)) >>',
      '<< /S /Launch /F (cmd.exe) >>',
      '<< /Type /EmbeddedFile >>',
      '<< /S /J#61vaScript /JS (x) >>',
      '<< /RichMedia 1 >>',
    ]) {
      const r = detectUploadType(makePdf({ extra }))
      assert.equal(r.ok, false, extra)
    }
    // Nama yang hanya berawalan sama (mis. /JSON, /Launcher) tidak ikut ditolak.
    assert.equal(detectUploadType(makePdf({ extra: '<< /JSONData 1 /Launcher 2 >>' })).ok, true)
    const noEof = Buffer.from(makePdf().toString('latin1').replace('%%EOF', ''), 'latin1')
    assert.equal(detectUploadType(noEof).ok, false)
    assert.equal(detectUploadType(Buffer.from('%PDF-9.9\n%%EOF', 'latin1')).ok, false)
  })

  test('PNG terpotong / tanpa IEND -> 415; kosong -> 400', () => {
    const png = makePng()
    assert.equal(detectUploadType(png.subarray(0, png.length - 12)).ok, false)
    assert.equal(detectUploadType(png.subarray(0, 20)).ok, false)
    const e = detectUploadType(Buffer.alloc(0))
    assert.equal(e.ok, false)
    if (!e.ok) assert.equal(e.status, 400)
  })
})

describe('R16 konfigurasi, nama, validasi', () => {
  const cwd = path.resolve('/srv/app')
  test('UPLOAD_DIR: wajib absolut, di luar folder aplikasi, tidak memuatnya, bukan akar', () => {
    assert.equal(uploadConfigFromEnv({}, cwd, path).ok, false)
    assert.equal(uploadConfigFromEnv({ UPLOAD_DIR: 'uploads' }, cwd, path).ok, false)
    assert.equal(uploadConfigFromEnv({ UPLOAD_DIR: path.join(cwd, 'public', 'uploads') }, cwd, path).ok, false)
    assert.equal(uploadConfigFromEnv({ UPLOAD_DIR: path.join(cwd, 'data') }, cwd, path).ok, false)
    assert.equal(uploadConfigFromEnv({ UPLOAD_DIR: cwd }, cwd, path).ok, false)
    assert.equal(uploadConfigFromEnv({ UPLOAD_DIR: path.resolve('/srv') }, cwd, path).ok, false)
    assert.equal(uploadConfigFromEnv({ UPLOAD_DIR: path.parse(cwd).root }, cwd, path).ok, false)
    const ok = uploadConfigFromEnv({ UPLOAD_DIR: path.resolve('/var/inapr-uploads') }, cwd, path)
    assert.equal(ok.ok, true)
    if (ok.ok) {
      assert.equal(ok.config.maxTempFiles, 200)
      assert.equal(ok.config.maxTempBytes, 100 * 1024 * 1024)
      assert.equal(ok.config.retentionDays, null)
    }
    const r = uploadConfigFromEnv({ UPLOAD_DIR: path.resolve('/var/u'), UPLOAD_RETENTION_DAYS: '365', UPLOAD_MAX_TEMP_FILES: '5' }, cwd, path)
    assert.ok(r.ok && r.config.retentionDays === 365 && r.config.maxTempFiles === 5)
    assert.equal(uploadConfigFromEnv({ UPLOAD_DIR: path.resolve('/var/u'), UPLOAD_RETENTION_DAYS: 'abc' }, cwd, path).ok, false)
  })

  test('path & nama unduhan dari data server saja (ASCII, tanpa kutip)', () => {
    const id = 'ab'.repeat(16)
    assert.equal(uploadRelPath(id, 'image/png'), `ab/${id}.png`)
    assert.ok(UPLOAD_REL_PATH_RE.test(uploadRelPath(id, 'application/pdf')))
    assert.ok(!UPLOAD_REL_PATH_RE.test(`../${id}.png`))
    const name = safeDownloadName(id, 'image/jpeg', 42)
    assert.equal(name, 'bukti-bayar-42-abababab.jpg')
    assert.match(name, /^[a-z0-9.-]+$/)
    assert.equal(safeDownloadName(id, 'application/pdf', null), 'bukti-bayar-abababab.pdf')
    assert.ok(isUploadId(id))
    assert.ok(!isUploadId(id.toUpperCase()))
    assert.ok(!isUploadId(`${id}0`))
    assert.equal(formatFileSize(1536), '2 KB')
    assert.equal(formatFileSize(2 * 1024 * 1024), '2,0 MB')
  })

  test('bukti_bayar_id di pendaftaran: opsional, 32 hex huruf kecil', () => {
    const now = new Date('2026-06-15T05:00:00Z')
    const base = { nama: 'Contoh Satu', email: 'a@contoh.example', institusi: 'Institut Contoh', tahun_daftar: currentYearWIB(now), persetujuan_privasi: true }
    const ok = validateRegistration({ ...base, bukti_bayar_id: 'a'.repeat(32) }, now)
    assert.ok(ok.ok && ok.data.bukti_bayar_id === 'a'.repeat(32))
    const none = validateRegistration(base, now)
    assert.ok(none.ok && none.data.bukti_bayar_id === null)
    for (const bad of ['A'.repeat(32), 'a'.repeat(31), '../x', 123, true]) {
      const r = validateRegistration({ ...base, bukti_bayar_id: bad }, now)
      assert.equal(r.ok, false)
      if (!r.ok) assert.equal(r.error, 'bukti_bayar_id tidak valid')
    }
  })

  test('rate limit unggah lebih ketat dari pendaftaran: 2/menit, 5/jam', () => {
    const l = new SlidingWindowLimiter(UPLOAD_IP_RULES)
    const t = 1_000_000
    assert.ok(l.hit('a', t).ok)
    assert.ok(l.hit('a', t + 1).ok)
    assert.equal(l.hit('a', t + 2).ok, false)
    let n = 0
    for (let i = 0; i < 10; i++) if (l.hit('b', t + i * 61_000).ok) n++
    assert.equal(n, 5)
  })
})

describe('R16 rute (statis)', () => {
  test('POST /api/public/uploads lewat writeRoute; tanpa Set-Cookie/CORS; tidak memakai request.formData()', () => {
    const route = src('app/api/public/uploads/route.ts')
    assert.match(route, /writeRoute\('uploads', postUpload\)/)
    const lib = src('lib/upload-routes.ts')
    assert.doesNotMatch(lib, /\.formData\(\)|['"]Set-Cookie['"]|Access-Control-Allow/i)
    assert.match(lib, /isAllowedOrigin\(req\)/)
    assert.match(lib, /limitUploadIp/)
  })

  test('GET /admin/berkas/[id] memakai requireAdminApi + header aman; proxy & next.config CSP sandbox sama', () => {
    const fn = src('lib/admin/upload-view-route.ts')
    assert.ok(fn.indexOf('requireAdminApi(req)') > 0 && fn.indexOf('requireAdminApi(req)') < fn.indexOf('readUploadForAdmin('))
    for (const h of ["'X-Content-Type-Options': 'nosniff'", "'Content-Security-Policy': UPLOAD_VIEW_CSP", "'Cache-Control': 'no-store'", 'Content-Disposition']) {
      assert.ok(fn.includes(h), h)
    }
    assert.match(src('lib/auth/constants.ts'), /UPLOAD_VIEW_CSP = "sandbox; default-src 'none'"/)
    assert.match(src('proxy.ts'), /UPLOAD_VIEW_CSP/)
    assert.match(src('next.config.ts'), /source: "\/admin\/berkas\/:path\*"[\s\S]{0,120}sandbox; default-src 'none'/)
  })

  test('UPLOAD_DIR tidak pernah disajikan: tidak ada berkas statis/rewrite ke direktori unggahan', () => {
    const cfg = src('next.config.ts')
    assert.doesNotMatch(cfg, /UPLOAD_DIR|uploads?\//i)
  })
})

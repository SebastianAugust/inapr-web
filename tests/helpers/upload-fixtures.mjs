/**
 * Berkas uji untuk unggah bukti bayar (R16): dibuat di memori, tanpa data pribadi.
 * Dipakai tests/upload.unit.test.ts, tests/db.integration.test.ts, scripts/test-api.mjs, scripts/e2e.mjs.
 */
import zlib from 'node:zlib'

function crc32(buf) {
  if (typeof zlib.crc32 === 'function') return zlib.crc32(buf) >>> 0
  let c
  let crc = 0xffffffff
  for (const b of buf) {
    c = (crc ^ b) & 0xff
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    crc = (crc >>> 8) ^ c
  }
  return (crc ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type, 'latin1'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}

/** PNG valid (CRC benar) w×h, warna solid. `extra` = chunk teks tambahan (mis. untuk uji polyglot). */
export function makePng({ width = 2, height = 2, rgb = [200, 40, 40], text } = {}) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 2 // truecolor
  const row = Buffer.concat([Buffer.from([0]), Buffer.from(Array.from({ length: width }, () => rgb).flat())])
  const raw = Buffer.concat(Array.from({ length: height }, () => row))
  const parts = [Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), chunk('IHDR', ihdr)]
  if (text) parts.push(chunk('tEXt', Buffer.from(`Comment\0${text}`, 'latin1')))
  parts.push(chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0)))
  return Buffer.concat(parts)
}

/** PNG berukuran kira-kira `bytes` (chunk teks pengisi acak-deterministik, tanpa markup). */
export function makeBigPng(bytes) {
  const filler = Buffer.alloc(Math.max(0, bytes - 80), 0x61)
  const base = makePng()
  const iendAt = base.length - 12
  return Buffer.concat([base.subarray(0, iendAt), chunk('zzZz', filler), base.subarray(iendAt)])
}

/** JPEG minimal (SOI, APP0 JFIF, ..., EOI) — cukup untuk deteksi magic bytes. */
export function makeJpeg() {
  return Buffer.concat([
    Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]),
    Buffer.from('JFIF\0', 'latin1'),
    Buffer.from([0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00]),
    Buffer.from([0xff, 0xdb, 0x00, 0x43, 0x00]),
    Buffer.alloc(64, 1),
    Buffer.from([0xff, 0xd9]),
  ])
}

/** PDF 1.4 satu halaman kosong dengan xref yang benar. `extra` disisipkan sebagai objek tambahan (uji aksi aktif). */
export function makePdf({ extra } = {}) {
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>',
  ]
  if (extra) objs.push(extra)
  let out = '%PDF-1.4\n%\xe2\xe3\xcf\xd3\n'
  const offsets = []
  objs.forEach((o, i) => {
    offsets.push(Buffer.byteLength(out, 'latin1'))
    out += `${i + 1} 0 obj\n${o}\nendobj\n`
  })
  const xrefAt = Buffer.byteLength(out, 'latin1')
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`
  for (const off of offsets) out += `${String(off).padStart(10, '0')} 00000 n \n`
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xrefAt}\n%%EOF\n`
  return Buffer.from(out, 'latin1')
}

export const HTML_DOC = Buffer.from('<!doctype html><html><body><script>alert(document.cookie)</script></body></html>')
export const EXE_STUB = Buffer.concat([Buffer.from('MZ', 'latin1'), Buffer.alloc(126, 0), Buffer.from('PE\0\0', 'latin1')])
/** Polyglot sederhana: tanda tangan PNG lalu HTML (struktur PNG tidak sah). */
export const PNG_HTML_POLYGLOT = Buffer.concat([makePng().subarray(0, 8), HTML_DOC])
/** Polyglot: PNG sah tetapi chunk teksnya berisi HTML/skrip. */
export const PNG_WITH_SCRIPT = makePng({ text: '<script>alert(1)</script>' })

/**
 * Badan multipart/form-data. parts: [{ name, filename?, contentType?, data }]. `filename` dikirim apa adanya
 * (boleh berisi ../, NUL, kutip) untuk menguji bahwa server tidak memakainya.
 */
export function buildMultipart(parts, boundary = `----inaprtest${Math.random().toString(16).slice(2)}`) {
  const chunks = []
  for (const p of parts) {
    let head = `--${boundary}\r\nContent-Disposition: form-data; name="${p.name}"`
    if (p.filename !== undefined) head += `; filename="${p.filename}"`
    head += '\r\n'
    if (p.contentType) head += `Content-Type: ${p.contentType}\r\n`
    head += '\r\n'
    chunks.push(Buffer.from(head, 'latin1'), Buffer.isBuffer(p.data) ? p.data : Buffer.from(String(p.data)), Buffer.from('\r\n'))
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`))
  return { body: Buffer.concat(chunks), contentType: `multipart/form-data; boundary=${boundary}`, boundary }
}

/** Satu berkas di kolom `berkas`. */
export function fileForm(data, { filename = 'bukti.png', contentType = 'image/png' } = {}) {
  return buildMultipart([{ name: 'berkas', filename, contentType, data }])
}

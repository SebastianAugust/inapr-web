// Unggah bukti bayar (R16): pemeriksaan berkas di klien, pemetaan respons server, permintaan multipart, payload.
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  formatProofSize,
  interpretUploadResponse,
  MAX_PROOF_BYTES,
  PROOF_ACCEPT,
  uploadProofTo,
  validateProofFile,
} from '../src/lib/upload.ts'
import { buildRegistrationBody } from '../src/lib/registration.ts'

const ID = '0123456789abcdef0123456789abcdef'

describe('pemeriksaan berkas di klien', () => {
  test('JPG/PNG/PDF ≤ 2 MB diterima; tipe kosong → ekstensi menentukan', () => {
    assert.equal(validateProofFile({ name: 'a.png', size: 10, type: 'image/png' }), null)
    assert.equal(validateProofFile({ name: 'a.jpeg', size: 10, type: 'image/jpeg' }), null)
    assert.equal(validateProofFile({ name: 'a.pdf', size: MAX_PROOF_BYTES, type: 'application/pdf' }), null)
    assert.equal(validateProofFile({ name: 'scan.PDF', size: 10, type: '' }), null)
  })
  test('kosong, > 2 MB, jenis lain → galat', () => {
    assert.equal(validateProofFile({ name: 'a.png', size: 0, type: 'image/png' }), 'empty')
    assert.equal(validateProofFile({ name: 'a.png', size: MAX_PROOF_BYTES + 1, type: 'image/png' }), 'tooLarge')
    assert.equal(validateProofFile({ name: 'a.gif', size: 10, type: 'image/gif' }), 'type')
    assert.equal(validateProofFile({ name: 'a.svg', size: 10, type: 'image/svg+xml' }), 'type')
    assert.equal(validateProofFile({ name: 'a.html', size: 10, type: 'text/html' }), 'type')
    assert.equal(validateProofFile({ name: 'a.exe', size: 10, type: '' }), 'type')
    // Ekstensi .png tetapi peramban melaporkan tipe lain → ditolak di klien (server tetap memeriksa isinya).
    assert.equal(validateProofFile({ name: 'a.png', size: 10, type: 'text/plain' }), 'type')
  })
  test('accept hanya JPG/PNG/PDF', () => {
    assert.equal(PROOF_ACCEPT, '.jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf')
  })
  test('ukuran tampil', () => {
    assert.equal(formatProofSize(2048), '2 KB')
    assert.equal(formatProofSize(1.5 * 1024 * 1024, 'id'), '1,5 MB')
    assert.equal(formatProofSize(1.5 * 1024 * 1024, 'en'), '1.5 MB')
  })
})

describe('respons unggah → hasil UI (sukses hanya 2xx + {ok:true,id})', () => {
  test('sukses', () => {
    assert.deepEqual(interpretUploadResponse(200, { ok: true, id: ID }), { status: 'ok', id: ID })
  })
  test('2xx tanpa id sah / bukan JSON → unavailable (tidak ada sukses palsu)', () => {
    assert.deepEqual(interpretUploadResponse(200, { ok: true }), { status: 'unavailable' })
    assert.deepEqual(interpretUploadResponse(200, { ok: true, id: '../x' }), { status: 'unavailable' })
    assert.deepEqual(interpretUploadResponse(200, null), { status: 'unavailable' })
  })
  test('kode galat server', () => {
    assert.deepEqual(interpretUploadResponse(413, { ok: false, error: 'x' }), { status: 'tooLarge' })
    assert.deepEqual(interpretUploadResponse(415, { ok: false, error: 'x' }), { status: 'type' })
    assert.deepEqual(interpretUploadResponse(429, { ok: false, error: 'x' }), { status: 'rate' })
    assert.deepEqual(interpretUploadResponse(503, { ok: false, error: 'unggah berkas belum tersedia' }), { status: 'disabled' })
    assert.deepEqual(interpretUploadResponse(400, { ok: false, error: '  hanya   satu berkas ' }), { status: 'rejected', message: 'hanya satu berkas' })
    assert.deepEqual(interpretUploadResponse(403, { ok: false, error: 'x' }), { status: 'error' })
    assert.deepEqual(interpretUploadResponse(500, { ok: false, error: 'x' }), { status: 'error' })
  })
  test('tanpa JSON (404/405/502/HTML) → unavailable', () => {
    for (const s of [404, 405, 413, 502, 503, 504]) assert.deepEqual(interpretUploadResponse(s, null), { status: 'unavailable' })
  })
})

describe('permintaan unggah', () => {
  test('POST multipart satu berkas di kolom "berkas", tanpa header Content-Type manual, same-origin', async () => {
    let seen: { url: string; init: RequestInit } | null = null
    const fetchImpl = (async (url: string, init: RequestInit) => {
      seen = { url, init }
      return new Response(JSON.stringify({ ok: true, id: ID }), { status: 200, headers: { 'content-type': 'application/json' } })
    }) as unknown as typeof fetch
    const file = new File([new Uint8Array([1, 2, 3])], 'bukti.png', { type: 'image/png' })
    const r = await uploadProofTo('/api/public/uploads', file, { fetchImpl })
    assert.deepEqual(r, { status: 'ok', id: ID })
    assert.ok(seen)
    const { url, init } = seen as { url: string; init: RequestInit }
    assert.equal(url, '/api/public/uploads')
    assert.equal(init.method, 'POST')
    assert.equal(init.credentials, 'same-origin')
    assert.ok(init.body instanceof FormData)
    const form = init.body as FormData
    assert.deepEqual([...form.keys()], ['berkas'])
    assert.ok(!('Content-Type' in (init.headers as Record<string, string>)), 'boundary diatur peramban')
  })
  test('jaringan putus / timeout → unavailable, tidak melempar', async () => {
    const boom = (async () => {
      throw new TypeError('network')
    }) as unknown as typeof fetch
    assert.deepEqual(await uploadProofTo('/u', new Blob(['x']), { fetchImpl: boom }), { status: 'unavailable' })
    const hang = ((_u: string, init: RequestInit) =>
      new Promise((_, reject) => init.signal?.addEventListener('abort', () => reject(new Error('abort'))))) as unknown as typeof fetch
    assert.deepEqual(await uploadProofTo('/u', new Blob(['x']), { fetchImpl: hang, timeoutMs: 20 }), { status: 'unavailable' })
  })
})

describe('payload pendaftaran dengan bukti_bayar_id', () => {
  const v = { nama: 'Contoh', email: 'c@contoh.test', institusi: 'Univ Contoh', tahun: '2026', bukti: '', honeypot: '' }
  test('id dikirim sebagai bukti_bayar_id; tanpa id → field tidak ada', () => {
    assert.equal(buildRegistrationBody('member', { ...v, buktiId: ID }).bukti_bayar_id, ID)
    assert.ok(!('bukti_bayar_id' in buildRegistrationBody('member', v)))
    assert.ok(!('bukti_bayar_id' in buildRegistrationBody('participant', { ...v, buktiId: ID })))
  })
  test('tautan dan berkas boleh bersamaan (kompatibel)', () => {
    const b = buildRegistrationBody('member', { ...v, bukti: 'https://example.org/b', buktiId: ID })
    assert.equal(b.bukti_bayar, 'https://example.org/b')
    assert.equal(b.bukti_bayar_id, ID)
  })
})

describe('formulir (statis)', () => {
  const src = readFileSync(new URL('../src/components/form/RegistrationForm.tsx', import.meta.url), 'utf8')
  test('unggah gagal → pendaftaran TIDAK dikirim (return sebelum submitRegistration) + tombol kirim tanpa berkas', () => {
    const upload = src.indexOf('await uploadProof(chosen)')
    const bail = src.indexOf("if (up.status !== 'ok')", upload)
    const ret = src.indexOf('return', bail)
    const submit = src.indexOf('await submitRegistration(', upload)
    assert.ok(upload > 0 && bail > upload && ret > bail && ret < submit)
    assert.match(src, /f\.upload\.sendWithout/)
  })
  test('input berkas berlabel, accept terbatas, tanpa pratinjau (tidak membaca isi berkas)', () => {
    assert.match(src, /accept=\{PROOF_ACCEPT\}/)
    assert.doesNotMatch(src, /FileReader|createObjectURL|readAsDataURL/)
  })
})

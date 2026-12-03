#!/usr/bin/env node
/**
 * Tes endpoint /api/public/* terhadap server yang SEDANG BERJALAN.
 *
 *   npm run build && npm start            (terminal 1; atau npm run dev)
 *   npm run test:api                      (terminal 2)
 *
 * Variabel:
 *   API_BASE   default http://localhost:3000
 *   DB_*       (dari .env.local bila ada) dipakai HANYA untuk memeriksa jumlah baris & membersihkan data uji.
 *
 * - Tanpa MySQL (GET members menjawab 503): tes yang butuh DB ditandai "TIDAK DIJALANKAN" (bukan lulus).
 * - Tiap kasus POST memakai IP palsu sendiri lewat X-Forwarded-For (server lokal tanpa proxy memakai entri paling kanan)
 *   dan email unik @r4-test.example agar rate limit antar-kasus tidak saling memengaruhi.
 * - Data uji ditulis ke DB dev (status Pending) dan dihapus di akhir bila koneksi DB langsung tersedia.
 * - Badan permintaan tidak pernah dicetak.
 */

const BASE = (process.env.API_BASE || 'http://localhost:3000').replace(/\/+$/, '')
const ORIGIN = new URL(BASE).origin
const RUN = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
const TEST_DOMAIN = 'r4-test.example'

const results = [] // { name, status: 'PASS'|'FAIL'|'SKIP', note }
const allResponses = [] // untuk pemeriksaan global (JSON, noindex, tanpa cookie/CORS)

// IP dokumentasi IPv6 (2001:db8::/32) dengan awalan acak per run: rate limit dari run sebelumnya tidak terbawa.
const IP_PREFIX = `2001:db8:${Math.floor(Math.random() * 0xffff).toString(16)}:${Math.floor(Math.random() * 0xffff).toString(16)}`
let ipCounter = 0
const nextIp = () => {
  ipCounter++
  return `${IP_PREFIX}::${ipCounter.toString(16)}`
}
const email = (tag) => `${tag}-${RUN}@${TEST_DOMAIN}`

function record(name, ok, note = '') {
  results.push({ name, status: ok ? 'PASS' : 'FAIL', note })
}
function skip(name, note) {
  results.push({ name, status: 'SKIP', note })
}

async function req(method, path, { body, headers = {}, raw = false, ip } = {}) {
  const h = { 'x-forwarded-for': ip || nextIp(), ...headers }
  let payload
  if (body !== undefined) {
    payload = raw ? body : JSON.stringify(body)
    if (!('content-type' in Object.fromEntries(Object.entries(h).map(([k, v]) => [k.toLowerCase(), v])))) {
      h['content-type'] = 'application/json'
    }
  }
  const init = { method, headers: h, body: payload, redirect: 'manual' }
  if (payload instanceof ReadableStream) init.duplex = 'half'
  const started = Date.now()
  const res = await fetch(`${BASE}${path}`, init)
  const text = method === 'HEAD' ? '' : await res.text()
  let json
  try {
    json = text ? JSON.parse(text) : undefined
  } catch {
    json = undefined
  }
  const out = { status: res.status, headers: res.headers, text, json, ms: Date.now() - started, method, path }
  allResponses.push(out)
  return out
}

const post = (path, body, opts = {}) =>
  req('POST', path, { body, ...opts, headers: { origin: ORIGIN, ...(opts.headers || {}) } })

const isJson = (r) => (r.headers.get('content-type') || '').startsWith('application/json')
const isErr = (r, status, msg) =>
  r.status === status && isJson(r) && r.json && r.json.ok === false && typeof r.json.error === 'string' && (!msg || r.json.error === msg)

// ---------- pemeriksa kontrak (aturan sama dengan landing/src/data/api.ts) ----------

const isStr = (v) => typeof v === 'string'
const strMax = (v, max) => isStr(v) && [...v].length <= max
const optStr = (v, max) => v === undefined || v === null || strMax(v, max)
const httpOk = (v) => {
  if (v === null || v === undefined) return true
  if (!strMax(v, 2000)) return false
  try {
    const u = new URL(v)
    return u.protocol === 'http:' || u.protocol === 'https:'
  } catch {
    return false
  }
}
const dateOk = (v) => {
  if (!isStr(v) || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  const d = new Date(`${v}T00:00:00Z`)
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v)
}
const ID_RE = /^[A-Za-z0-9_-]{1,100}$/
const SLUG_RE = /^[a-z0-9-]{1,120}$/
const PRIVATE_KEYS = ['email', 'member_id', 'nomor_keanggotaan_lama', 'peserta', 'participants', 'status', 'terbit', 'jumlah_peserta', 'telepon', 'created_at', 'updated_at', 'tampil_di_publik']
const EMAIL_IN_TEXT = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/

function allowedKeys(item, keys) {
  return Object.keys(item).every((k) => keys.includes(k))
}

const CHECK = {
  members: (it) => strMax(it.nama, 200) && it.nama.trim() !== '' && (it.institusi === undefined || strMax(it.institusi, 200)) && allowedKeys(it, ['nama', 'institusi']),
  archives: (it) =>
    dateOk(it.tanggal) && strMax(it.tema, 300) && it.tema.trim() !== '' && optStr(it.waktu, 40) && optStr(it.penyaji, 200) &&
    optStr(it.institusi, 200) && httpOk(it.youtube_url) && httpOk(it.materi_url) &&
    allowedKeys(it, ['tanggal', 'waktu', 'penyaji', 'institusi', 'tema', 'youtube_url', 'materi_url']),
  activities: (it) =>
    (typeof it.id === 'number' || isStr(it.id)) && ID_RE.test(String(it.id)) && strMax(it.tema, 300) && it.tema.trim() !== '' &&
    (it.jenis === undefined || isStr(it.jenis)) && (it.tanggal === undefined || dateOk(it.tanggal)) &&
    (it.tanggal_selesai === undefined || dateOk(it.tanggal_selesai)) && optStr(it.waktu, 40) && optStr(it.penyaji, 200) &&
    optStr(it.institusi, 200) && optStr(it.lokasi, 300) && optStr(it.deskripsi, 5000) && httpOk(it.youtube_url) &&
    httpOk(it.materi_url) && typeof it.pendaftaran_dibuka === 'boolean' &&
    allowedKeys(it, ['id', 'jenis', 'tanggal', 'tanggal_selesai', 'waktu', 'tema', 'penyaji', 'institusi', 'lokasi', 'deskripsi', 'youtube_url', 'materi_url', 'pendaftaran_dibuka']),
  news: (it) =>
    isStr(it.slug) && SLUG_RE.test(it.slug) && strMax(it.judul, 200) && it.judul.trim() !== '' && (it.ringkasan === undefined || strMax(it.ringkasan, 500)) &&
    dateOk(it.tanggal) && optStr(it.penulis, 200) && httpOk(it.gambar_url) &&
    allowedKeys(it, ['slug', 'judul', 'ringkasan', 'tanggal', 'penulis', 'gambar_url', 'isi']),
  publications: (it) =>
    (typeof it.id === 'number' || isStr(it.id)) && ID_RE.test(String(it.id)) && strMax(it.judul, 300) && it.judul.trim() !== '' &&
    optStr(it.penulis, 300) && (it.tahun === null || (Number.isInteger(it.tahun) && it.tahun >= 1900 && it.tahun <= 2100)) &&
    ['Prosiding', 'Jurnal', 'Lainnya'].includes(it.jenis) && optStr(it.sumber, 300) && httpOk(it.url) &&
    allowedKeys(it, ['id', 'judul', 'penulis', 'tahun', 'jenis', 'sumber', 'url']),
}
const MAX_ITEMS = { members: 2000, archives: 500, activities: 1000, news: 500, publications: 500 }

// ---------- koneksi DB langsung (opsional) ----------

async function openDb() {
  if (!process.env.DB_USER || !process.env.DB_NAME) return null
  try {
    const mysql = (await import('mysql2/promise')).default
    const conn = await mysql.createConnection({
      host: process.env.DB_HOST || '127.0.0.1',
      port: Number(process.env.DB_PORT || 3306),
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD || '',
      database: process.env.DB_NAME,
      connectTimeout: 3000,
    })
    return conn
  } catch (err) {
    console.log(`(DB langsung tidak tersedia: ${err && err.code ? err.code : 'galat'})`)
    return null
  }
}

async function count(db, sql, params) {
  const [rows] = await db.query(sql, params)
  return Number(rows[0].n)
}

// ---------- kasus ----------

const GET_ENDPOINTS = ['members', 'archives', 'activities', 'news', 'publications']

async function main() {
  console.log(`Tes API terhadap ${BASE} (run ${RUN})`)
  let probe
  try {
    probe = await req('GET', '/api/public/members')
  } catch (err) {
    console.error(`Server tidak terjangkau di ${BASE}: ${err && err.cause ? err.cause.code : err}`)
    console.error('Jalankan dulu: npm run build && npm start  (atau npm run dev), lalu ulangi.')
    process.exit(2)
  }
  const dbUp = probe.status === 200
  const db = dbUp ? await openDb() : null
  console.log(`MySQL via API: ${dbUp ? 'tersedia' : `TIDAK tersedia (GET members = ${probe.status})`}; DB langsung: ${db ? 'ya' : 'tidak'}`)
  const NODB = 'TIDAK DIJALANKAN: MySQL tidak tersedia'
  const NODIRECT = 'TIDAK DIJALANKAN: tanpa koneksi DB langsung (DB_* tidak diset)'

  // --- GET: bentuk kontrak / perilaku tanpa DB ---
  const lists = {}
  for (const ep of GET_ENDPOINTS) {
    const r = await req('GET', `/api/public/${ep}`)
    if (dbUp) {
      const items = r.json && r.json.items
      const okShape = r.status === 200 && isJson(r) && Array.isArray(items) && Object.keys(r.json).length === 1 && items.length <= MAX_ITEMS[ep]
      const bad = okShape ? items.filter((it) => !CHECK[ep](it)) : []
      record(`GET ${ep}: bentuk sesuai kontrak & bisa dipetakan landing`, okShape && bad.length === 0, okShape ? `${items.length} item, ${bad.length} tidak valid` : `status ${r.status}`)
      record(`GET ${ep}: Cache-Control daftar`, r.headers.get('cache-control') === 'public, s-maxage=300, stale-while-revalidate=3600', r.headers.get('cache-control') || '')
      const leaked = okShape && items.some((it) => PRIVATE_KEYS.some((k) => k in it))
      const emailLeak = ep === 'members' || ep === 'activities' ? EMAIL_IN_TEXT.test(r.text) : false
      record(`GET ${ep}: tanpa data privat`, okShape && !leaked && !emailLeak, leaked ? 'kunci privat' : emailLeak ? 'alamat email di respons' : '')
      lists[ep] = okShape ? items : []
    } else {
      record(`GET ${ep} tanpa DB: 503 JSON no-store`, isErr(r, 503) && r.headers.get('cache-control') === 'no-store', `status ${r.status}`)
      skip(`GET ${ep}: bentuk kontrak & data privat`, NODB)
    }
  }

  // HEAD
  {
    const r = await req('HEAD', '/api/public/archives')
    record('HEAD archives: status sama dengan GET, tanpa badan', r.status === (dbUp ? 200 : 503) && r.text === '', `status ${r.status}`)
  }

  // --- detail ---
  if (dbUp) {
    const act = (lists.activities || [])[0]
    if (act) {
      const r = await req('GET', `/api/public/activities/${encodeURIComponent(String(act.id))}`)
      record('GET activities/{id}: { item } sesuai kontrak', r.status === 200 && r.json && CHECK.activities(r.json.item) && Object.keys(r.json).length === 1, `status ${r.status}`)
    } else skip('GET activities/{id}', 'tidak ada kegiatan terbit (jalankan db:seed:dev)')
    const nw = (lists.news || [])[0]
    if (nw) {
      const r = await req('GET', `/api/public/news/${nw.slug}`)
      record('GET news/{slug}: { item } + isi teks', r.status === 200 && r.json && CHECK.news(r.json.item) && (r.json.item.isi === null || strMax(r.json.item.isi, 20000)), `status ${r.status}`)
    } else skip('GET news/{slug}', 'tidak ada berita terbit (jalankan db:seed:dev)')
    const r1 = await req('GET', '/api/public/activities/99999999')
    record('GET activities/{id} tidak ada -> 404 not_found', isErr(r1, 404, 'not_found'), `status ${r1.status}`)
    const r2 = await req('GET', '/api/public/activities/3')
    record('GET activities/3 (seed: tidak terbit) -> 404', isErr(r2, 404, 'not_found'), `status ${r2.status}`)
    const r3 = await req('GET', '/api/public/news/berita-contoh-draf')
    record('GET news/berita-contoh-draf (seed: draf) -> 404', isErr(r3, 404, 'not_found'), `status ${r3.status}`)
  } else {
    skip('GET activities/{id} & news/{slug}: bentuk + tidak terbit -> 404', NODB)
  }

  // --- parameter dinamis tidak valid (tanpa query) ---
  const BAD_IDS = ["' OR 1=1 --", '"; DROP TABLE members; --', 'a'.repeat(121), '1 2', '<script>']
  for (const bad of BAD_IDS) {
    const e = encodeURIComponent(bad)
    const a = await req('GET', `/api/public/activities/${e}`)
    const n = await req('GET', `/api/public/news/${e}`)
    const p = await post(`/api/public/activities/${e}/register`, { nama: 'Contoh', email: email('badid'), persetujuan_privasi: true })
    record(`id/slug tidak valid (${bad.slice(0, 16)}) -> 404 JSON`, isErr(a, 404, 'not_found') && isErr(n, 404, 'not_found') && isErr(p, 404, 'not_found'), `${a.status}/${n.status}/${p.status}`)
  }
  {
    const r = await req('GET', '/api/public/news/Huruf-Besar')
    record('slug huruf besar -> 404', isErr(r, 404, 'not_found'), `status ${r.status}`)
  }

  // --- metode & path ---
  for (const ep of [...GET_ENDPOINTS, 'activities/1', 'news/contoh']) {
    for (const m of ['POST', 'PUT', 'PATCH', 'DELETE']) {
      const r = await req(m, `/api/public/${ep}`, { headers: { origin: ORIGIN } })
      record(`${m} ${ep} -> 405 JSON + Allow`, isErr(r, 405) && r.headers.get('allow') === 'GET, HEAD, OPTIONS', `status ${r.status}`)
    }
  }
  {
    const r = await req('GET', `/api/public/activities/${'a'.repeat(101)}`)
    record('id > 100 karakter -> 404', isErr(r, 404, 'not_found'), `status ${r.status}`)
    const o = await req('OPTIONS', '/api/public/members', { headers: { origin: 'https://evil.example' } })
    record('OPTIONS members -> 204 Allow GET, HEAD, OPTIONS, tanpa CORS', o.status === 204 && o.headers.get('allow') === 'GET, HEAD, OPTIONS' && !o.headers.get('access-control-allow-origin'), `status ${o.status}`)
  }
  for (const ep of ['registrations', 'activities/1/register']) {
    for (const m of ['GET', 'PUT', 'PATCH', 'DELETE']) {
      const r = await req(m, `/api/public/${ep}`)
      record(`${m} ${ep} -> 405 JSON + Allow`, isErr(r, 405) && r.headers.get('allow') === 'POST, OPTIONS', `status ${r.status}`)
    }
    const h = await req('HEAD', `/api/public/${ep}`)
    record(`HEAD ${ep} -> 405`, h.status === 405 && h.headers.get('allow') === 'POST, OPTIONS', `status ${h.status}`)
    const o = await req('OPTIONS', `/api/public/${ep}`, { headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST' } })
    record(`OPTIONS ${ep} -> 204 Allow, tanpa CORS`, o.status === 204 && o.headers.get('allow') === 'POST, OPTIONS' && !o.headers.get('access-control-allow-origin'), `status ${o.status}`)
  }
  for (const p of ['/api/public', '/api/public/tidak-ada', '/api/public/activities/1/lain']) {
    const r = await req('GET', p)
    const q = await req('POST', p, { headers: { origin: ORIGIN } })
    record(`${p} -> 404 JSON`, isErr(r, 404, 'not_found') && isErr(q, 404, 'not_found'), `${r.status}/${q.status}`)
  }

  // --- POST: validasi badan ---
  const REG = '/api/public/registrations'
  const year = new Date(Date.now() + 7 * 3600e3).getUTCFullYear()
  const valid = (tag, extra = {}) => ({
    nama: 'Contoh Uji R4',
    email: email(tag),
    institusi: 'Institut Contoh',
    tahun_daftar: year,
    bukti_bayar: 'https://example.org/bukti/1',
    persetujuan_privasi: true,
    ...extra,
  })

  {
    const r = await post(REG, JSON.stringify(valid('ct')), { raw: true, headers: { 'content-type': 'text/plain' } })
    const f = await post(REG, 'nama=x', { raw: true, headers: { 'content-type': 'application/x-www-form-urlencoded' } })
    record('Content-Type salah -> 415', isErr(r, 415) && isErr(f, 415), `${r.status}/${f.status}`)
  }
  {
    const big = JSON.stringify(valid('big', { nama: 'x'.repeat(11 * 1024) }))
    const r = await post(REG, big, { raw: true })
    const enc = new TextEncoder()
    let sent = 0
    const stream = new ReadableStream({
      pull(c) {
        if (sent >= 12) return c.close()
        sent++
        c.enqueue(enc.encode(sent === 1 ? '{"nama":"' : 'x'.repeat(1024)))
      },
    })
    let s
    try {
      s = await post(REG, stream, { raw: true })
    } catch (err) {
      s = { status: `putus (${err && err.cause ? err.cause.code : 'galat'})` }
    }
    record('badan > 10 KB -> 413 (Content-Length & chunked)', isErr(r, 413) && isErr(s, 413), `${r.status}/${s.status}`)
  }
  {
    const a = await post(REG, '{"nama": "x",', { raw: true })
    const b = await post(REG, '[1,2]', { raw: true })
    const c = await post(REG, '"teks"', { raw: true })
    record('JSON rusak / bukan objek -> 400', isErr(a, 400) && isErr(b, 400) && isErr(c, 400), `${a.status}/${b.status}/${c.status}`)
  }
  {
    const evil = await post(REG, valid('o1'), { headers: { origin: 'https://evil.example', 'sec-fetch-site': 'cross-site' } })
    const none = await req('POST', REG, { body: valid('o2') })
    const nul = await post(REG, valid('o3'), { headers: { origin: 'null' } })
    record('asal salah / tanpa Origin -> 403', isErr(evil, 403) && isErr(none, 403) && isErr(nul, 403), `${evil.status}/${none.status}/${nul.status}`)
    const sfs = await req('POST', REG, { body: valid('o4', { nama: 'x' }), headers: { 'sec-fetch-site': 'same-origin' } })
    record('Sec-Fetch-Site same-origin diterima (lanjut ke validasi)', isErr(sfs, 400), `status ${sfs.status}`)
  }
  const cases = [
    ['nama kurang', (b) => delete b.nama],
    ['email kurang', (b) => delete b.email],
    ['institusi kurang', (b) => delete b.institusi],
    ['tahun_daftar kurang', (b) => delete b.tahun_daftar],
    ['nama 1 karakter', (b) => (b.nama = 'x')],
    ['nama > 200', (b) => (b.nama = 'x'.repeat(201))],
    ['email salah', (b) => (b.email = 'bukan-email')],
    ['email > 254', (b) => (b.email = `${'a'.repeat(250)}@x.org`)],
    ['tahun lalu', (b) => (b.tahun_daftar = year - 1)],
    ['tahun +2', (b) => (b.tahun_daftar = year + 2)],
    ['tahun string', (b) => (b.tahun_daftar = String(year))],
    ['bukti_bayar javascript:', (b) => (b.bukti_bayar = 'javascript:alert(1)')],
    ['bukti_bayar data:', (b) => (b.bukti_bayar = 'data:text/html,<script>alert(1)</script>')],
    ['persetujuan_privasi false', (b) => (b.persetujuan_privasi = false)],
    ['persetujuan_privasi absen', (b) => delete b.persetujuan_privasi],
    ['persetujuan_privasi "true"', (b) => (b.persetujuan_privasi = 'true')],
  ]
  for (const [name, mut] of cases) {
    const b = valid(`v-${name.replace(/\W+/g, '')}`)
    mut(b)
    const r = await post(REG, b)
    record(`registrations ${name} -> 400`, isErr(r, 400) && r.json.error.length <= 200, `status ${r.status}`)
  }
  {
    const pcases = [
      ['email salah', { nama: 'Contoh', email: 'x', persetujuan_privasi: true }],
      ['persetujuan absen', { nama: 'Contoh', email: email('p1') }],
      ['institusi 1 karakter', { nama: 'Contoh', email: email('p2'), institusi: 'x', persetujuan_privasi: true }],
    ]
    for (const [name, b] of pcases) {
      const r = await post('/api/public/activities/1/register', b)
      record(`activities/1/register ${name} -> 400`, isErr(r, 400), `status ${r.status}`)
    }
  }

  // --- honeypot (tidak menyentuh DB) ---
  {
    const e = email('honeypot')
    const r = await post(REG, valid('honeypot', { alamat_web: 'http://spam.example' }))
    const q = await post('/api/public/activities/1/register', { nama: 'Bot', email: e, alamat_web: 'x', persetujuan_privasi: true })
    record('honeypot terisi -> 200 {ok:true} palsu', r.status === 200 && r.text === '{"ok":true}' && q.status === 200 && q.text === '{"ok":true}', `${r.status}/${q.status}`)
    if (db) {
      const n = await count(db, 'SELECT COUNT(*) AS n FROM members WHERE email = ?', [email('honeypot')])
      const m = await count(db, 'SELECT COUNT(*) AS n FROM activity_participants WHERE email = ?', [e])
      record('honeypot: tidak ada baris tersimpan', n === 0 && m === 0, `${n}/${m}`)
    } else skip('honeypot: tidak ada baris tersimpan', NODIRECT)
  }

  // --- rate limit ---
  {
    const ip = nextIp()
    const statuses = []
    let last
    for (let i = 0; i < 6; i++) {
      last = await post(REG, valid(`rl${i}`, { nama: 'x' }), { ip })
      statuses.push(last.status)
    }
    const ra = Number(last.headers.get('retry-after'))
    record('rate limit IP 5/menit -> 429 + Retry-After', statuses.slice(0, 5).every((s) => s === 400) && isErr(last, 429) && ra >= 1 && ra <= 60, statuses.join(','))
  }
  {
    const e = valid('rlmail')
    const statuses = []
    let last
    for (let i = 0; i < 4; i++) {
      last = await post(REG, e)
      statuses.push(last.status)
    }
    const expectFirst = dbUp ? 200 : 503
    record('rate limit email 3/jam -> 429 + Retry-After', statuses.slice(0, 3).every((s) => s === expectFirst) && isErr(last, 429) && Number(last.headers.get('retry-after')) > 0, statuses.join(','))
  }

  // --- field lebih: diabaikan ---
  {
    const r = await post(REG, valid('extra', { member_id: 'INAPR-HACK-1', status: 'Active', tampil_di_publik: true, id: 1 }))
    if (dbUp) {
      record('field tak dikenal diabaikan -> 200', r.status === 200 && r.text === '{"ok":true}', `status ${r.status}`)
      if (db) {
        const [rows] = await db.query('SELECT member_id, status, tampil_di_publik FROM members WHERE email = ?', [email('extra')])
        const row = rows[0]
        record('field tak dikenal tidak disimpan (Pending, tanpa member_id, tidak tampil)', !!row && row.member_id === null && row.status === 'Pending' && Number(row.tampil_di_publik) === 0)
      } else skip('field tak dikenal tidak disimpan', NODIRECT)
    } else {
      record('field tak dikenal tidak membuat 400 (lolos validasi; tanpa DB -> 503)', isErr(r, 503), `status ${r.status}`)
    }
  }

  // --- DB: sukses, duplikat, injeksi, XSS, kegiatan ---
  if (dbUp) {
    const dupBody = valid('dup')
    const a = await post(REG, dupBody)
    const b = await post(REG, { ...dupBody, email: dupBody.email.toUpperCase(), nama: 'Nama Lain' })
    const same = a.status === 200 && a.status === b.status && a.text === b.text && a.text === '{"ok":true}'
    record('email duplikat dua kali -> dua jawaban identik 200 {ok:true}', same, `${a.status}/${b.status}, ${a.ms}ms vs ${b.ms}ms`)
    record('email duplikat: waktu respons serupa (selisih < 250 ms)', Math.abs(a.ms - b.ms) < 250, `${a.ms}ms vs ${b.ms}ms`)
    if (db) {
      const n = await count(db, 'SELECT COUNT(*) AS n FROM members WHERE email = ?', [dupBody.email])
      record('email duplikat = satu baris DB', n === 1, `${n} baris`)
    } else skip('email duplikat = satu baris DB', NODIRECT)

    const before = db ? await count(db, 'SELECT COUNT(*) AS n FROM members', []) : null
    const sqli = await post(REG, valid('sqli', { nama: '"; DROP TABLE members; --', institusi: "' OR 1=1 --" }))
    const xss = await post(REG, valid('xss', { nama: '<script>alert(1)</script>' }))
    const still = await req('GET', '/api/public/members')
    record('SQL injection di body tersimpan sebagai teks; tabel utuh', sqli.status === 200 && still.status === 200, `${sqli.status}/${still.status}`)
    if (db) {
      const after = await count(db, 'SELECT COUNT(*) AS n FROM members', [])
      const [rows] = await db.query('SELECT nama, institusi FROM members WHERE email IN (?, ?) ORDER BY email', [email('sqli'), email('xss')])
      const byName = rows.map((r) => r.nama)
      record('injeksi/XSS: tepat +2 baris, nilai disimpan apa adanya (teks)', after === before + 2 && byName.includes('"; DROP TABLE members; --') && byName.includes('<script>alert(1)</script>'), `${before}->${after}`)
    } else skip('injeksi/XSS: isi baris DB', NODIRECT)
    record('XSS: respons berupa JSON (bukan HTML), nosniff', xss.status === 200 && isJson(xss) && xss.headers.get('x-content-type-options') === 'nosniff')

    const open = (lists.activities || []).find((x) => x.pendaftaran_dibuka === true)
    const closed = (lists.activities || []).find((x) => x.pendaftaran_dibuka === false)
    if (open) {
      const pe = email('peserta')
      const p1 = await post(`/api/public/activities/${open.id}/register`, { nama: 'Peserta Uji', email: pe, persetujuan_privasi: true })
      const p2 = await post(`/api/public/activities/${open.id}/register`, { nama: 'Peserta Uji', email: pe, institusi: 'Universitas Contoh', persetujuan_privasi: true })
      record('peserta: sukses & duplikat identik 200 {ok:true}', p1.text === '{"ok":true}' && p2.text === '{"ok":true}' && p1.status === 200 && p2.status === 200, `${p1.status}/${p2.status}`)
      if (db) {
        const n = await count(db, 'SELECT COUNT(*) AS n FROM activity_participants WHERE email = ?', [pe])
        record('peserta duplikat = satu baris DB', n === 1, `${n} baris`)
      } else skip('peserta duplikat = satu baris DB', NODIRECT)
      const detail = await req('GET', `/api/public/activities/${open.id}`)
      record('detail kegiatan tidak memuat data peserta', detail.status === 200 && !detail.text.includes(pe) && !EMAIL_IN_TEXT.test(detail.text))
    } else skip('pendaftaran peserta (kegiatan dibuka)', 'tidak ada kegiatan dibuka (seed: id 1)')
    if (closed) {
      const r = await post(`/api/public/activities/${closed.id}/register`, { nama: 'Peserta Uji', email: email('tutup'), persetujuan_privasi: true })
      record('kegiatan ditutup -> 400 "pendaftaran ditutup"', isErr(r, 400, 'pendaftaran ditutup'), `status ${r.status}`)
    } else skip('kegiatan ditutup', 'tidak ada kegiatan tertutup (seed: id 2)')
    {
      const r = await post('/api/public/activities/3/register', { nama: 'Peserta Uji', email: email('draf'), persetujuan_privasi: true })
      record('kegiatan tidak terbit (seed id 3) -> 400 "pendaftaran ditutup"', isErr(r, 400, 'pendaftaran ditutup'), `status ${r.status}`)
      const n = await post('/api/public/activities/99999999/register', { nama: 'Peserta Uji', email: email('nf'), persetujuan_privasi: true })
      record('kegiatan id tidak ada -> 404', isErr(n, 404, 'not_found'), `status ${n.status}`)
      const s = await post('/api/public/activities/abc/register', { nama: 'Peserta Uji', email: email('nf2'), persetujuan_privasi: true })
      record('kegiatan id non-numerik (pola valid) -> 404', isErr(s, 404, 'not_found'), `status ${s.status}`)
    }
  } else {
    skip('pendaftaran sukses, email duplikat (jawaban identik + satu baris)', NODB)
    skip('SQL injection / XSS di body tersimpan sebagai teks', NODB)
    skip('pendaftaran peserta: dibuka / ditutup / tidak terbit / id tidak ada', NODB)
    const r = await post('/api/public/activities/1/register', { nama: 'Peserta Uji', email: email('nodb'), persetujuan_privasi: true })
    record('POST valid tanpa DB -> 503 JSON (bukan sukses palsu)', isErr(r, 503), `status ${r.status}`)
  }

  // --- pemeriksaan global ---
  {
    const nonJson = allResponses.filter((r) => r.status !== 204 && r.method !== 'HEAD' && !(isJson(r) && r.json !== undefined))
    record('semua respons (termasuk galat) JSON', nonJson.length === 0, nonJson.slice(0, 3).map((r) => `${r.method} ${r.path} ${r.status}`).join('; '))
    const ct = allResponses.filter((r) => r.status !== 204 && r.headers.get('content-type') !== 'application/json; charset=utf-8')
    record('Content-Type: application/json; charset=utf-8', ct.length === 0, ct.slice(0, 3).map((r) => `${r.method} ${r.path}`).join('; '))
    const robots = allResponses.filter((r) => !/noindex/.test(r.headers.get('x-robots-tag') || ''))
    record('X-Robots-Tag: noindex di semua respons', robots.length === 0, `${robots.length} tanpa`)
    const cookies = allResponses.filter((r) => r.headers.get('set-cookie') || r.headers.get('access-control-allow-origin'))
    record('tanpa Set-Cookie & tanpa header CORS', cookies.length === 0, `${cookies.length} respons`)
    const leaky = allResponses.filter((r) => r.json && r.json.ok === false && /(sql|select|insert|stack|errno|ER_|members|registrations|at \w+ \()/i.test(r.json.error))
    record('pesan galat tanpa detail internal', leaky.length === 0, leaky.slice(0, 2).map((r) => r.json.error).join('; '))
    const okEcho = allResponses.filter((r) => r.method === 'POST' && r.status === 200 && r.text !== '{"ok":true}')
    record('sukses POST tanpa id/gema data', okEcho.length === 0)
    const postCache = allResponses.filter((r) => r.method === 'POST' && r.headers.get('cache-control') !== 'no-store')
    record('POST & galat: Cache-Control no-store', postCache.length === 0, `${postCache.length} respons`)
  }

  // --- bersih-bersih ---
  if (db) {
    try {
      await db.query('DELETE FROM activity_participants WHERE email LIKE ?', [`%-${RUN}@${TEST_DOMAIN}`])
      await db.query('DELETE FROM members WHERE email LIKE ?', [`%-${RUN}@${TEST_DOMAIN}`]) // registrations ikut (CASCADE)
      console.log('(data uji dihapus dari DB)')
    } catch (err) {
      console.log(`(gagal menghapus data uji: ${err && err.code})`)
    }
    await db.end()
  } else if (dbUp) {
    console.log(`(data uji TIDAK dihapus: hapus manual baris dengan email *-${RUN}@${TEST_DOMAIN})`)
  }

  // --- laporan ---
  const pad = (s) => s.padEnd(5)
  for (const r of results) console.log(`${pad(r.status)} ${r.name}${r.note ? `  [${r.note}]` : ''}`)
  const n = (s) => results.filter((r) => r.status === s).length
  console.log(`\nLULUS ${n('PASS')}  GAGAL ${n('FAIL')}  TIDAK DIJALANKAN ${n('SKIP')}  (total ${results.length})`)
  process.exit(n('FAIL') > 0 ? 1 : 0)
}

main().catch((err) => {
  console.error('test-api: galat tak terduga:', err && err.message, err && err.cause ? String(err.cause.code || err.cause.message) : '')
  process.exit(1)
})

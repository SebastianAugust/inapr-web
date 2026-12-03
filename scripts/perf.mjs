#!/usr/bin/env node
/**
 * Pengukuran kinerja ringan (R9) terhadap server yang SEDANG BERJALAN (sebaiknya `npm run build && npm start`).
 *
 *   npm run perf                       (API_BASE default http://localhost:3000; PERF_N default 200)
 *
 * Per GET publik: p50/p95/maks waktu respons dari N permintaan berurutan (lokal, tanpa jaringan), status, ukuran
 * badan mentah dan gzip. Dengan MySQL lokal (DB_* di .env.local, DB yang sama dengan server): jumlah query per
 * permintaan (selisih `Com_select` global; cache `use cache` membuat permintaan berulang 0 query) dan EXPLAIN query
 * publik (indeks terpakai). Tanpa MySQL bagian DB ditandai TIDAK DIJALANKAN; angka API publik saat itu = jalur 503.
 */
import http from 'node:http'
import net from 'node:net'
import { gzipSync } from 'node:zlib'

const BASE = (process.env.API_BASE || 'http://localhost:3000').replace(/\/+$/, '')
const N = Number(process.env.PERF_N || 200)
const u = new URL(BASE)

const ROUTES = [
  '/', '/daftar', '/kegiatan', '/kegiatan/1', '/webinar', '/anggota', '/kontak', '/privasi', '/berita', '/berita/berita-contoh-terbit', '/publikasi',
  '/api/public/members', '/api/public/archives', '/api/public/activities', '/api/public/activities/1', '/api/public/news',
  '/api/public/news/berita-contoh-terbit', '/api/public/publications',
]

function get(p, headers = {}) {
  return new Promise((resolve, reject) => {
    const t0 = process.hrtime.bigint()
    const r = http.request({ host: u.hostname, port: u.port || 80, path: p, method: 'GET', headers }, (res) => {
      const chunks = []
      res.on('data', (d) => chunks.push(d))
      res.on('end', () => {
        const ms = Number(process.hrtime.bigint() - t0) / 1e6
        resolve({ status: res.statusCode, ms, body: Buffer.concat(chunks), headers: res.headers })
      })
    })
    r.on('error', reject)
    r.end()
  })
}

const pct = (arr, p) => {
  const s = [...arr].sort((a, b) => a - b)
  return s[Math.min(s.length - 1, Math.ceil((p / 100) * s.length) - 1)]
}
const kb = (n) => `${(n / 1024).toFixed(1)} KB`

console.log(`Server ${BASE}, ${N} permintaan berurutan per rute\n`)
console.log('rute | status | p50 ms | p95 ms | maks ms | ukuran | gzip | cache-control')
console.log('--- | --- | --- | --- | --- | --- | --- | ---')
for (const p of ROUTES) {
  await get(p) // pemanasan
  const times = []
  let last
  for (let i = 0; i < N; i++) {
    last = await get(p)
    times.push(last.ms)
  }
  const raw = last.body.length
  const gz = gzipSync(last.body).length
  console.log(`${p} | ${last.status} | ${pct(times, 50).toFixed(1)} | ${pct(times, 95).toFixed(1)} | ${Math.max(...times).toFixed(1)} | ${kb(raw)} | ${kb(gz)} | ${last.headers['cache-control'] || ''}`)
}
const enc = await get('/', { 'accept-encoding': 'gzip, br' })
console.log(`\nKompresi HTML oleh server: content-encoding=${enc.headers['content-encoding'] || '(tidak ada)'}`)

// ---------- DB: jumlah query + EXPLAIN ----------
const host = process.env.DB_HOST || '127.0.0.1'
const port = Number(process.env.DB_PORT || 3306)
const portOpen = () =>
  new Promise((resolve) => {
    const s = net.connect({ host, port })
    s.setTimeout(1500, () => (s.destroy(), resolve(false)))
    s.once('connect', () => (s.destroy(), resolve(true)))
    s.once('error', () => resolve(false))
  })
if (!process.env.DB_USER || !process.env.DB_NAME || !['127.0.0.1', 'localhost', '::1'].includes(host) || !(await portOpen())) {
  console.log('\nJumlah query per permintaan & EXPLAIN: TIDAK DIJALANKAN (MySQL lokal tidak tersedia / DB_* tidak diatur)')
} else {
  const { default: mysql } = await import('mysql2/promise')
  const conn = await mysql.createConnection({ host, port, user: process.env.DB_USER, password: process.env.DB_PASSWORD || '', database: process.env.DB_NAME })
  const selects = async () => Number((await conn.query("SHOW GLOBAL STATUS LIKE 'Com_select'"))[0][0].Value)
  console.log('\nrute API | jumlah SELECT untuk satu permintaan (setelah pengukuran di atas; 0 = dilayani cache `use cache`)')
  for (const p of ROUTES.filter((r) => r.startsWith('/api/'))) {
    const a = await selects()
    await get(`${p}`)
    const b = await selects()
    console.log(`${p} | ${b - a - 1} SELECT (0 = dari cache use cache)`)
  }
  const EXPLAINS = {
    members: "SELECT nama, institusi FROM members WHERE status = 'Active' AND tampil_di_publik = 1 ORDER BY nama ASC, id ASC LIMIT 2000",
    archives: 'SELECT tanggal, waktu, penyaji, institusi, tema, youtube_url, materi_url FROM activity_archives ORDER BY tanggal DESC, id DESC LIMIT 500',
    activities: 'SELECT a.id FROM activities a WHERE a.terbit = 1 ORDER BY a.tanggal IS NULL, a.tanggal DESC, a.id DESC LIMIT 1000',
    activity: 'SELECT a.id FROM activities a WHERE a.id = 1 AND a.terbit = 1',
    news: "SELECT slug, judul FROM news WHERE status = 'Terbit' ORDER BY tanggal DESC, id DESC LIMIT 500",
    newsDetail: "SELECT slug, isi FROM news WHERE slug = 'berita-contoh-terbit' AND status = 'Terbit'",
    publications: 'SELECT id, judul FROM publications WHERE terbit = 1 ORDER BY tahun IS NULL, tahun DESC, id DESC LIMIT 500',
  }
  console.log('\nquery | type | key | rows | Extra')
  for (const [name, sql] of Object.entries(EXPLAINS)) {
    const [rows] = await conn.query(`EXPLAIN ${sql}`)
    for (const r of rows) console.log(`${name} | ${r.type} | ${r.key ?? '-'} | ${r.rows} | ${r.Extra ?? ''}`)
  }
  await conn.end()
}

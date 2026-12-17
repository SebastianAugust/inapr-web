#!/usr/bin/env node
/**
 * Tes end-to-end menyeluruh (R9). Satu perintah menyiapkan semuanya sendiri:
 *
 *   npm run e2e                      (build + start + semua langkah)
 *   npm run e2e -- --skip-build      (pakai hasil build yang ada)
 *
 * Variabel (opsional): E2E_PORT (bawaan 3190), E2E_DB_NAME (bawaan `${DB_NAME}_e2e_test`, WAJIB berakhiran _test),
 * E2E_KEEP_DB=1 (DB uji tidak dihapus di akhir), BROWSER_PATH (Chrome/Edge untuk CDP).
 *
 * Urutan:
 *   0. DB uji (hanya MySQL LOKAL; DB_* dari .env.local): DROP + CREATE `${DB_NAME}_e2e_test` -> migrate -> seed.dev ->
 *      superadmin + pengurus uji (password acak, TIDAK dicetak). Database utama tidak disentuh.
 *   1. `npm run build` lalu `next start` (port E2E_PORT) dengan DB_NAME = DB uji.
 *   (a) semua rute situs 200 + judul/isi benar, redirect URL lama 301, 404 kustom;
 *   (b) landing memanggil /api/public/* di browser headless (CDP) dan menampilkan data (DB) / data lokal (tanpa DB);
 *       API publik tanpa kolom privat;
 *   (c) daftar anggota via POST -> admin login -> setujui -> muncul di /api/public/members dan /anggota;
 *   (d) kegiatan dibuka -> daftar peserta -> admin melihat; kegiatan ditutup/tidak terbit ditolak;
 *   (e) berita Draft vs Terbit (seed + ubah lewat formulir admin);
 *   (g) pendaftaran LEWAT FORMULIR /daftar di browser -> tampil Menunggu di /admin/pendaftaran -> Setujui (R11);
 *   (h) tema admin: default terang walau OS gelap, toggle + ingat pilihan, tanpa kilatan (R11);
 *   (i) tema landing: default terang walau OS gelap (emulasi CDP), toggle + ingat pilihan, tanpa kilatan; kolom jebakan
 *       formulir (`isian_q7x2k`, payload `alamat_web`) terisi -> tepat 1 POST, 200 {ok:true}, TANPA baris baru, log server
 *       mencatat alasannya tanpa data pribadi; pembanding isian normal -> baris Pending (R13);
 *   (f) logout mencabut sesi (cookie lama 401, baris sesi terhapus); peran pengurus ditolak dari halaman superadmin;
 *   (j) email (R15, server SMTP TIRUAN lokal; tidak ada email keluar): setujui -> Member ID, tolak -> alasan,
 *       header-injection, SMTP mati -> aksi tetap sukses + antrean failed -> mail:flush -> sent, halaman Antrean email +
 *       Kirim ulang (dua tahap, audit), lupa kata sandi (jawaban identik, token benar/salah/lemah/dipakai ulang/
 *       kedaluwarsa, sesi dicabut), log tanpa alamat/token.
 *   (k) unggah bukti bayar (R16, UPLOAD_DIR = folder sementara di luar repo): formulir /daftar + berkas di browser ->
 *       unggah lalu pendaftaran Pending (tertaut) -> admin membuka "Lihat bukti" (header aman, audit) -> Setujui;
 *       tanpa sesi/peran; berkas palsu ditolak -> "Kirim tanpa berkas"; uploads:purge; log tanpa nama berkas/email.
 * Tanpa MySQL: langkah DB ditandai TIDAK DIJALANKAN (bukan lulus); (a) dan sebagian (b) tetap dijalankan.
 * Server yang dijalankan skrip ini selalu dihentikan di akhir.
 */
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdtemp, rm, utimes, writeFile } from 'node:fs/promises'
import os from 'node:os'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { hashPassword } from '../lib/auth/password.ts'
import { startFakeSmtp } from '../tests/helpers/fake-smtp.mjs'
import * as fx from '../tests/helpers/upload-fixtures.mjs'
import { findBrowser, launch, loginViaForm } from './cdp-browser.mjs'
import { connect, dbConfigFromEnv, loadEnvFiles, runMigrations, runSeedDev } from './migrate.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = new Set(process.argv.slice(2))
loadEnvFiles()

const PORT = Number(process.env.E2E_PORT || 3190)
const BASE = `http://localhost:${PORT}`
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '::1'])
const DB_HOST = process.env.DB_HOST || '127.0.0.1'
const DB_PORT = Number(process.env.DB_PORT || 3306)
const TEST_DB = process.env.E2E_DB_NAME || `${process.env.DB_NAME || 'inapr'}_e2e_test`

const results = []
// Progres langsung (bukan hanya ringkasan di akhir) agar tidak pernah "menunggu tanpa output".
const progress = (msg) => console.log(`[e2e ${new Date().toISOString().slice(11, 19)}] ${msg}`)
const label = (s) => (s === 'SKIP' ? 'TIDAK DIJALANKAN' : s)
const push = (r) => {
  results.push(r)
  progress(`${label(r.status)}  ${r.section} :: ${r.name}${r.note ? `  (${r.note})` : ''}`)
}
const record = (section, name, ok, note = '') => push({ section, name, status: ok ? 'PASS' : 'FAIL', note })
const skip = (section, name, note) => push({ section, name, status: 'SKIP', note })

// Batas waktu: build (E2E_BUILD_TIMEOUT_MS, bawaan 10 mnt) dan seluruh proses (E2E_TIMEOUT_MS, bawaan 14 mnt).
const BUILD_TIMEOUT_MS = Number(process.env.E2E_BUILD_TIMEOUT_MS || 10 * 60_000)
const TOTAL_TIMEOUT_MS = Number(process.env.E2E_TIMEOUT_MS || 14 * 60_000)

/** Menghentikan proses beserta anak-anaknya (Windows: taskkill /T; lainnya: SIGTERM lalu SIGKILL). */
function killTree(proc) {
  if (!proc || proc.exitCode !== null || proc.killed) return
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/PID', String(proc.pid), '/T', '/F'], { stdio: 'ignore', timeout: 15_000 })
  } else {
    proc.kill('SIGTERM')
    setTimeout(() => proc.exitCode === null && proc.kill('SIGKILL'), 3000).unref()
  }
}

let ipN = 0
const IP_PREFIX = `2001:db8:e2e:${randomBytes(2).toString('hex')}`
const nextIp = () => `${IP_PREFIX}::${(++ipN).toString(16)}`

function portOpen(h, p, timeoutMs = 1500) {
  return new Promise((resolve) => {
    const s = net.connect({ host: h, port: p })
    const done = (v) => {
      s.destroy()
      resolve(v)
    }
    s.setTimeout(timeoutMs, () => done(false))
    s.once('connect', () => done(true))
    s.once('error', () => done(false))
  })
}

async function dbSkipReason() {
  if (process.env.NODE_ENV === 'production') return 'NODE_ENV=production'
  if (!process.env.DB_USER) return 'DB_USER tidak diatur (.env.local tidak ada?)'
  if (!LOCAL_HOSTS.has(DB_HOST)) return 'DB_HOST bukan lokal'
  if (!/^[A-Za-z0-9_]{1,60}_test$/.test(TEST_DB)) return 'E2E_DB_NAME harus [A-Za-z0-9_] dan berakhiran _test'
  if (!(await portOpen(DB_HOST, DB_PORT))) return `MySQL tidak tersedia di ${DB_HOST}:${DB_PORT}`
  return false
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/** Jalankan `node <args>` tanpa memblokir event loop; hasil { status, stdout, stderr }. */
function runNode(nodeArgs, env, timeoutMs = 60_000) {
  return new Promise((resolve) => {
    const p = spawn(process.execPath, nodeArgs, { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] })
    let stdout = ''
    let stderr = ''
    p.stdout.on('data', (d) => (stdout += d))
    p.stderr.on('data', (d) => (stderr += d))
    const t = setTimeout(() => killTree(p), timeoutMs)
    p.on('close', (status) => {
      clearTimeout(t)
      resolve({ status, stdout, stderr })
    })
  })
}

async function http(method, p, { body, headers = {}, cookie } = {}) {
  const h = { 'x-forwarded-for': nextIp(), ...headers }
  if (cookie) h.cookie = cookie
  if (body !== undefined) h['content-type'] = 'application/json'
  const res = await fetch(`${BASE}${p}`, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual' })
  const text = method === 'HEAD' ? '' : await res.text()
  let json
  try {
    json = text ? JSON.parse(text) : undefined
  } catch {
    json = undefined
  }
  return { status: res.status, headers: res.headers, text, json }
}
const items = (r) => (Array.isArray(r.json?.items) ? r.json.items : [])

// ---------- 0. DB uji ----------
let dbSkip = await dbSkipReason()
let DB_NOTE = dbSkip ? `TIDAK DIJALANKAN: ${dbSkip}` : ''
let conn = null
const creds = { superEmail: '', superPw: '', pengurusEmail: '', pengurusPw: '' }

// SMTP TIRUAN (R15): server Next diarahkan ke sini; email hanya ditangkap di memori.
let smtp = null
let smtpPort = 0
// UNGGAH (R16): folder sementara di luar repo (dihapus di akhir); berkas uji (nama "asli") di folder terpisah.
let uploadDir = ''
let fixturesDir = ''
const smtpEnv = () =>
  smtpPort
    ? { SMTP_HOST: '127.0.0.1', SMTP_PORT: String(smtpPort), SMTP_SECURE: 'false', SMTP_USER: '', SMTP_PASSWORD: '', MAIL_FROM: 'INAPR Uji <noreply@e2e-test.example>', MAIL_REPLY_TO: '' }
    : {}

async function prepareDb() {
  const S = '0. DB uji'
  const steps = ['kosongkan DB uji', 'db:migrate', 'db:seed:dev', 'buat admin uji (superadmin + pengurus)']
  if (dbSkip) {
    for (const n of steps) skip(S, n, DB_NOTE)
    return
  }
  let root = null
  try {
    root = await connect(dbConfigFromEnv({ database: '' }))
    await root.query(`DROP DATABASE IF EXISTS \`${TEST_DB}\``)
    await root.query(`CREATE DATABASE \`${TEST_DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`)
  } catch (err) {
    // Pesan jelas (tanpa rahasia). Langkah DB berikutnya ditandai TIDAK DIJALANKAN; (a) dan (b) tetap jalan.
    const code = err?.code || 'galat'
    const hint = /ACCESS_DENIED/.test(code) ? `; user DB butuh hak atas \`${TEST_DB}\` (GRANT oleh root)` : ''
    record(S, `kosongkan DB uji (${TEST_DB})`, false, `${code}${hint}`)
    dbSkip = `DB uji gagal disiapkan (${code})`
    DB_NOTE = `TIDAK DIJALANKAN: ${dbSkip}`
    for (const n of steps.slice(1)) skip(S, n, DB_NOTE)
    return
  } finally {
    await root?.end().catch(() => root.destroy())
  }
  record(S, `kosongkan DB uji (${TEST_DB})`, true)
  conn = await connect(dbConfigFromEnv({ database: TEST_DB }))
  const ran = await runMigrations(conn, { log: () => {} })
  record(S, 'db:migrate', ran.length > 0, `${ran.length} berkas`)
  await runSeedDev(conn)
  const [m] = await conn.query('SELECT COUNT(*) AS n FROM members')
  record(S, 'db:seed:dev', Number(m[0]?.n) >= 3)
  const tag = randomBytes(3).toString('hex')
  creds.superEmail = `super-${tag}@e2e-test.example`
  creds.superPw = `Uji-${randomBytes(12).toString('base64url')}`
  creds.pengurusEmail = `pengurus-${tag}@e2e-test.example`
  creds.pengurusPw = `Uji-${randomBytes(12).toString('base64url')}`
  await conn.query(
    "INSERT INTO admins (email, nama, kata_sandi_hash, peran, aktif) VALUES (?, 'Superadmin E2E', ?, 'superadmin', 1), (?, 'Pengurus E2E', ?, 'pengurus', 1)",
    [creds.superEmail, await hashPassword(creds.superPw), creds.pengurusEmail, await hashPassword(creds.pengurusPw)],
  )
  record(S, 'buat admin uji (superadmin + pengurus)', true)
}

// ---------- 1. build + start ----------
let server = null
async function buildAndStart() {
  const S = '1. build + start'
  if (args.has('--skip-build')) {
    skip(S, 'npm run build', 'dilewati (--skip-build); memakai .next yang ada')
  } else {
    const t0 = Date.now()
    progress(`npm run build dimulai (batas ${Math.round(BUILD_TIMEOUT_MS / 60_000)} mnt)`)
    const r = spawnSync('npm run build', {
      cwd: ROOT,
      shell: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      timeout: BUILD_TIMEOUT_MS,
    })
    const timedOut = r.error?.code === 'ETIMEDOUT'
    record(S, 'npm run build', r.status === 0, `${Math.round((Date.now() - t0) / 1000)} dtk${timedOut ? ', BATAS WAKTU' : ''}`)
    if (r.status !== 0) {
      console.error(String(r.stdout).slice(-3000), String(r.stderr).slice(-3000))
      return false
    }
  }
  if (!existsSync(path.join(ROOT, '.next', 'BUILD_ID'))) {
    record(S, 'hasil build ada', false, '.next/BUILD_ID tidak ada')
    return false
  }
  if (await portOpen('127.0.0.1', PORT, 500)) {
    record(S, `port ${PORT} bebas`, false, 'port dipakai proses lain; atur E2E_PORT')
    return false
  }
  // Server SELALU memakai DB uji (juga bila DB uji gagal disiapkan -> API 503), tidak pernah DB utama.
  const env = { ...process.env, PORT: String(PORT), APP_ORIGIN: BASE, DB_NAME: TEST_DB, ...smtpEnv(), UPLOAD_DIR: uploadDir }
  const nextBin = path.join(ROOT, 'node_modules', 'next', 'dist', 'bin', 'next')
  progress(`next start -p ${PORT} dimulai`)
  server = spawn(process.execPath, [nextBin, 'start', '-p', String(PORT)], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] })
  let log = ''
  server.stdout.on('data', (d) => (log += d))
  server.stderr.on('data', (d) => (log += d))
  const end = Date.now() + 60_000
  while (Date.now() < end) {
    try {
      const r = await fetch(`${BASE}/`, { redirect: 'manual' })
      if (r.status === 200) {
        record(S, `next start (port ${PORT}) siap`, true)
        server.logText = () => log
        return true
      }
    } catch {
      // belum siap
    }
    await sleep(500)
  }
  record(S, 'next start siap dalam 60 dtk', false, log.slice(-500))
  return false
}

// ---------- (a) rute situs ----------
const SITE_ROUTES = [
  ['/', 'INAPR · Indonesian Association for Pattern Recognition'],
  ['/daftar', 'Daftar anggota · INAPR'],
  ['/kegiatan', 'Kegiatan · INAPR'],
  ['/kegiatan/1', 'Detail kegiatan · INAPR'],
  ['/webinar', 'Arsip webinar · INAPR'],
  ['/anggota', 'Direktori anggota · INAPR'],
  ['/kontak', 'Kontak · INAPR'],
  ['/privasi', 'Kebijakan privasi · INAPR'],
  ['/berita', 'Berita · INAPR'],
  ['/berita/berita-contoh-terbit', 'Detail berita · INAPR'],
  ['/publikasi', 'Publikasi · INAPR'],
  ['/admin/login', null],
]
const OLD_REDIRECTS = [
  ['/index.html', '/'],
  ['/welcome.html', '/'],
  ['/activities.html', '/kegiatan'],
  ['/conferences.html', '/kegiatan'],
  ['/contact.html', '/kontak'],
  ['/memberlist.html', '/anggota'],
  ['/webinar.html', '/webinar'],
]

async function siteRoutes() {
  const S = '(a) rute situs'
  for (const [p, title] of SITE_ROUTES) {
    const r = await http('GET', p)
    const t = /<title>([^<]*)<\/title>/.exec(r.text)?.[1] ?? ''
    const html = (r.headers.get('content-type') || '').startsWith('text/html')
    const okTitle = title === null ? /Masuk|INAPR/i.test(t) : t === title
    // Isi benar: HTML prerender (bukan cangkang kosong) dan tidak ada sisa lorem/teks galat Next.
    const prerendered = p === '/admin/login' ? r.text.includes('login-email') : /<div id="root">\s*<[a-z]/i.test(r.text)
    record(S, `GET ${p} -> 200 HTML, judul & isi`, r.status === 200 && html && okTitle && prerendered, `${r.status} "${t}"`)
  }
  for (const [from, to] of OLD_REDIRECTS) {
    const r = await http('GET', from)
    const loc = r.headers.get('location') || ''
    record(S, `redirect lama ${from} -> 301 ${to}`, r.status === 301 && new URL(loc, BASE).pathname === to, `${r.status} ${loc}`)
  }
  const robots = await http('GET', '/robots.txt')
  record(S, 'GET /robots.txt di akar -> 200 text/plain (draf: Disallow)', robots.status === 200 && /^text\/plain/.test(robots.headers.get('content-type') || '') && /User-agent/i.test(robots.text), String(robots.status))
  const nf = await http('GET', '/halaman-yang-tidak-ada')
  record(S, 'path tak dikenal -> 404 halaman kustom', nf.status === 404 && /tidak ditemukan/i.test(nf.text), String(nf.status))
}

// ---------- (b) landing memanggil API ----------
const LANDING_API = [
  ['/anggota', '/api/public/members', 'Dr. Contoh Satu'],
  ['/webinar', '/api/public/archives', 'Arsip Contoh: Pengenalan Pola'],
  ['/kegiatan', '/api/public/activities', 'Konferensi Contoh Pengenalan Pola'],
  ['/kegiatan/1', '/api/public/activities/1', 'Konferensi Contoh Pengenalan Pola'],
  ['/berita', '/api/public/news', 'Berita Contoh Terbit'],
  ['/berita/berita-contoh-terbit', '/api/public/news/berita-contoh-terbit', 'Paragraf pertama berita contoh'],
  ['/publikasi', '/api/public/publications', 'Makalah Contoh tentang Pengenalan Pola'],
]
const PRIVATE_KEYS = ['email', 'member_id', 'nomor_keanggotaan_lama', 'status', 'terbit', 'peserta', 'jumlah_peserta', 'tampil_di_publik', 'kata_sandi_hash']
const PRIVATE_VALUES = ['@contoh.example', 'INAPR-2025-', '99900000001', 'Calon Contoh Tiga', 'Berita Contoh Draf', 'Kegiatan Contoh (Draf']

async function landingApi(page) {
  const S = '(b) landing + API publik'
  // API langsung: bentuk + tanpa data privat.
  for (const p of ['/api/public/members', '/api/public/archives', '/api/public/activities', '/api/public/news', '/api/public/publications']) {
    const r = await http('GET', p)
    if (dbSkip) {
      record(S, `GET ${p} tanpa DB -> 503 JSON (landing memakai data lokal)`, r.status === 503 && r.json?.ok === false, String(r.status))
      continue
    }
    const keys = new Set(items(r).flatMap((i) => Object.keys(i)))
    const leakedKey = PRIVATE_KEYS.find((k) => keys.has(k))
    const leakedVal = PRIVATE_VALUES.find((v) => r.text.includes(v))
    record(S, `GET ${p} 200 {items}, tanpa kolom/nilai privat`, r.status === 200 && items(r).length > 0 && !leakedKey && !leakedVal, leakedKey || leakedVal || `${items(r).length} item`)
  }
  if (!page) {
    for (const [p] of LANDING_API) skip(S, `browser: ${p} memanggil API`, 'TIDAK DIJALANKAN: Chrome/Edge tidak ditemukan')
    return
  }
  for (const [p, api, marker] of LANDING_API) {
    page.clearRequests()
    await page.goto(`${BASE}${p}`)
    // Landing memuat data saat bagian daftar mendekati layar (IntersectionObserver); gulir agar pasti terpicu.
    await page.eval('window.scrollTo(0, document.body.scrollHeight)').catch(() => {})
    let called = false
    for (const end = Date.now() + 10_000; !called && Date.now() < end; await sleep(200)) {
      called = page.requests().some((r) => r.method === 'GET' && new URL(r.url).pathname === api)
    }
    if (dbSkip) {
      // Tanpa DB: API 503 -> landing jatuh ke data lokal; halaman tetap berisi (tidak kosong, tanpa layar galat).
      const ok = await page.waitFor('document.querySelector("main") && document.querySelector("main").innerText.trim().length > 50', 8000)
      record(S, `browser: ${p} memanggil ${api} dan tetap menampilkan konten (fallback)`, called && ok)
      skip(S, `browser: ${p} menampilkan data DB ("${marker}")`, DB_NOTE)
    } else {
      const shown = await page.waitFor(`document.body.innerText.includes(${JSON.stringify(marker)})`, 10_000)
      const leak = await page.eval(`${JSON.stringify(PRIVATE_VALUES)}.find((v) => document.body.innerText.includes(v)) || ''`)
      record(S, `browser: ${p} memanggil ${api} dan menampilkan data DB`, called && shown && !leak, leak ? `bocor: ${leak}` : '')
    }
  }
}

// ---------- (c)-(f) alur DB ----------
const DB_FLOWS = {
  c: [
    'POST /api/public/registrations -> 200 {ok:true}, baris Pending',
    'admin login (formulir) -> dasbor',
    'pendaftaran tampil di panel -> Setujui -> Member ID terbit',
    'anggota baru muncul di GET /api/public/members (tanpa email/Member ID)',
    'anggota baru tampil di halaman /anggota',
  ],
  d: [
    'POST peserta ke kegiatan dibuka (id 1) -> 200',
    'kegiatan ditutup (id 2) -> 400, tidak terbit (id 3) -> 400/404',
    'admin melihat peserta di /admin/peserta/1 (HTML ter-escape)',
  ],
  e: [
    'seed: Terbit ada di /api/public/news, Draft tidak; detail Draft 404',
    'ubah Draft -> Terbit lewat formulir admin -> muncul di API publik',
    'ubah kembali ke Draft -> hilang dari API publik',
  ],
  g: [
    'formulir /daftar di browser -> POST 200 {ok:true} + pesan sukses + baris Pending di DB',
    'pendaftaran formulir tampil di /admin/pendaftaran (Menunggu)',
    'buka detail -> Setujui -> Member ID terbit',
  ],
  h: [
    'skrip tema sinkron (/admin-theme.js) ada di HTML sebelum markup admin (login & panel)',
    'kunjungan pertama dengan OS gelap: /admin/login dan /admin tetap TERANG',
    'tombol "Tema gelap" (aria-pressed) mengganti ke gelap dan menyimpan pilihan',
    'muat ulang: tetap gelap sejak elemen admin pertama muncul (tanpa kilatan terang); kembali ke terang',
  ],
  i: [
    'landing: kunjungan pertama dengan OS gelap -> / dan /daftar TERANG sejak <body> pertama',
    'landing: tombol tema -> gelap (aria-pressed), tersimpan; muat ulang gelap sejak <body> pertama (tanpa kilatan)',
    'formulir: kolom jebakan (isian_q7x2k) terisi -> tepat 1 POST (alamat_web terkirim) -> 200 {ok:true}, TANPA baris baru',
    'log server mencatat "kolom jebakan ... terisi" tanpa nama/email/isi jebakan',
    'pembanding: isian normal (jebakan kosong) -> tepat 1 POST 200 {ok:true}, baris Pending ada',
  ],
  f: [
    'pengurus ditolak dari halaman superadmin (/admin/akun, /admin/pengaturan-nomor, /admin/audit-log)',
    'login API -> /api/admin/me 200 -> logout 200 -> cookie lama 401, baris sesi terhapus',
    'tombol Keluar di browser -> /admin/login; /admin kembali meminta login',
  ],
}
DB_FLOWS.j = [
  'setujui (c) -> email ke pemohon memuat Member ID; satu penerima; teks + HTML tanpa gambar/pelacak',
  'tolak di panel (alasan) -> email memuat alasan; nama ber-CR/LF (langsung di DB) tidak menambah header/penerima',
  'SMTP mati -> Setujui tetap sukses; antrean failed -> SMTP hidup -> npm run mail:flush -> sent + email tertangkap',
  'halaman Antrean email (superadmin): status tampil, tanpa isi email, penerima disamarkan; pengurus ditolak',
  'Kirim ulang (dua tahap) -> Email terkirim; audit_log email.resend',
  'lupa sandi: jawaban identik email dikenal/tak dikenal (status, isi, durasi ±); hanya yang dikenal menerima tautan',
  'atur ulang: token salah 400, kata sandi lemah 400 (token tetap), formulir browser sukses, sesi lama 401, token dipakai ulang 400, login sandi baru 200',
  'token kedaluwarsa -> halaman & API menolak',
  'log server tanpa alamat email uji maupun token reset',
]
DB_FLOWS.k = [
  'formulir /daftar + berkas PNG di browser -> POST uploads 200 lalu POST registrations 200 -> Pending, unggahan tertaut',
  'berkas di UPLOAD_DIR bernama acak (bukan nama asli), tidak tersaji di URL publik mana pun',
  'admin: detail pendaftaran punya tautan "Lihat bukti" (tab baru, noopener) -> browser membuka image/png',
  'GET /admin/berkas/[id]: isi sama, nosniff, CSP sandbox, no-store, inline + nama aman; ?unduh=1 attachment; audit upload.view/download',
  'tanpa sesi -> redirect login; cookie palsu -> 401; pengurus 200; id acak 404; unggahan belum tertaut 404',
  'Setujui pendaftaran berbukti -> Member ID terbit',
  'berkas palsu (teks berekstensi .png) -> server 415 -> kotak galat + "Kirim pendaftaran tanpa berkas" -> sukses tanpa berkas',
  'npm run uploads:purge -> unggahan tak tertaut > 24 jam dan berkas yatim terhapus',
  'log server tanpa nama berkas asli maupun email uji',
]
const SECTION = {
  c: '(c) daftar anggota -> setujui',
  d: '(d) kegiatan -> peserta',
  e: '(e) berita Draft vs Terbit',
  g: '(g) daftar LEWAT FORMULIR browser -> admin -> setujui',
  h: '(h) tema admin terang/gelap',
  i: '(i) landing: tema default terang + kolom jebakan formulir',
  f: '(f) peran, logout, sesi',
  j: '(j) email & lupa kata sandi (SMTP tiruan)',
  k: '(k) unggah bukti bayar -> admin -> setujui',
}

function cookieFrom(setCookies) {
  for (const c of setCookies) {
    const m = /^((?:__Host-)?inapr_admin)=([^;]+)/.exec(c)
    if (m && m[2]) return `${m[1]}=${m[2]}`
  }
  return ''
}

async function dbFlows(page) {
  if (dbSkip || !page) {
    const why = dbSkip ? DB_NOTE : 'TIDAK DIJALANKAN: Chrome/Edge tidak ditemukan'
    for (const k of Object.keys(DB_FLOWS)) for (const n of DB_FLOWS[k]) skip(SECTION[k], n, why)
    return
  }
  const tag = randomBytes(4).toString('hex')
  const ORIGIN = BASE

  // (c)
  {
    const S = SECTION.c
    const nama = `Pemohon E2E ${tag}`
    const email = `pemohon-${tag}@e2e-test.example`
    const year = new Date(Date.now() + 7 * 3600_000).getUTCFullYear()
    const r = await http('POST', '/api/public/registrations', {
      headers: { origin: ORIGIN },
      body: { nama, email, institusi: 'Universitas Uji E2E', tahun_daftar: year, persetujuan_privasi: true },
    })
    const [rows] = await conn.query(
      "SELECT r.id FROM registrations r JOIN members m ON m.id = r.anggota_id WHERE m.email = ? AND m.status = 'Pending'",
      [email],
    )
    const regId = rows[0]?.id
    record(S, DB_FLOWS.c[0], r.status === 200 && r.json?.ok === true && !!regId, String(r.status))
    await loginViaForm(page, BASE, creds.superEmail, creds.superPw)
    record(S, DB_FLOWS.c[1], await page.waitFor('location.pathname === "/admin" && /Dasbor/.test(document.body.innerText)'))
    await page.goto(`${BASE}/admin/pendaftaran/${regId}`)
    await page.waitFor('[...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "Setujui")')
    await page.clickButton('Setujui')
    await page.waitFor('[...document.querySelectorAll("button")].some((b) => b.textContent.trim().startsWith("Ya, setujui"))')
    await page.clickButton('Ya, setujui dan terbitkan Member ID')
    const approved = await page.waitFor('/Member ID terbit: \\S+/.test(document.body.innerText)')
    const memberId = /Member ID terbit: (\S+)/.exec(await page.text())?.[1] ?? ''
    record(S, DB_FLOWS.c[2], approved && memberId.length > 0)
    const pub = await http('GET', '/api/public/members')
    record(S, DB_FLOWS.c[3], pub.text.includes(nama) && !pub.text.includes(email) && !(memberId && pub.text.includes(memberId)))
    page.clearRequests()
    await page.goto(`${BASE}/anggota`)
    const shownC = await page.waitFor(`document.body.innerText.includes(${JSON.stringify(nama)})`, 10_000)
    const diagC = shownC
      ? ''
      : `DIAG api=${page.requests().filter((q) => new URL(q.url).pathname === '/api/public/members').map((q) => `${q.status}${q.fromCache ? ':cache' : ':net'}`).join('+')} ` +
        `rows=${await page.eval('document.querySelectorAll("table tbody tr, [role=row]").length').catch(() => '?')} ` +
        `scrollH=${await page.eval('document.body.scrollHeight + "/" + innerHeight').catch(() => '?')} ` +
        `contoh=${await page.eval('document.body.innerText.includes("Dr. Contoh Satu")').catch(() => '?')}`
    record(S, DB_FLOWS.c[4], shownC, diagC)
  }

  // (d)
  {
    const S = SECTION.d
    const nama = `<img src=x onerror=alert(1)> Peserta ${tag}`
    const body = (e) => ({ nama, email: e, institusi: 'Institut Uji', persetujuan_privasi: true })
    const r1 = await http('POST', '/api/public/activities/1/register', { headers: { origin: ORIGIN }, body: body(`peserta-${tag}@e2e-test.example`) })
    const [pc] = await conn.query('SELECT COUNT(*) AS n FROM activity_participants WHERE kegiatan_id = 1 AND email = ?', [`peserta-${tag}@e2e-test.example`])
    record(S, DB_FLOWS.d[0], r1.status === 200 && Number(pc[0]?.n) === 1, String(r1.status))
    const r2 = await http('POST', '/api/public/activities/2/register', { headers: { origin: ORIGIN }, body: body(`peserta2-${tag}@e2e-test.example`) })
    const r3 = await http('POST', '/api/public/activities/3/register', { headers: { origin: ORIGIN }, body: body(`peserta3-${tag}@e2e-test.example`) })
    record(S, DB_FLOWS.d[1], r2.status === 400 && [400, 404].includes(r3.status), `${r2.status}/${r3.status}`)
    await page.goto(`${BASE}/admin/peserta/1`)
    const seen = await page.waitFor(`document.body.innerText.includes(${JSON.stringify(`Peserta ${tag}`)})`)
    const asText = await page.eval(`document.body.innerText.includes(${JSON.stringify(nama)}) && !document.querySelector('main img')`)
    record(S, DB_FLOWS.d[2], seen && asText)
  }

  // (e)
  {
    const S = SECTION.e
    const slugs = async () => items(await http('GET', '/api/public/news')).map((n) => n.slug)
    const s0 = await slugs()
    const draftDetail = await http('GET', '/api/public/news/berita-contoh-draf')
    record(S, DB_FLOWS.e[0], s0.includes('berita-contoh-terbit') && !s0.includes('berita-contoh-draf') && draftDetail.status === 404)
    const setStatus = async (status) => {
      await page.goto(`${BASE}/admin/berita/2`)
      await page.waitFor('document.querySelector("#news-edit-status")')
      await page.fill('#news-edit-status', status)
      await page.clickButton('Simpan perubahan')
      await page.waitFor('/Perubahan berita disimpan/.test(document.body.innerText)', 8000)
      await sleep(300)
    }
    await setStatus('Terbit')
    const s1 = await slugs()
    const d1 = await http('GET', '/api/public/news/berita-contoh-draf')
    record(S, DB_FLOWS.e[1], s1.includes('berita-contoh-draf') && d1.status === 200)
    await setStatus('Draft')
    const s2 = await slugs()
    record(S, DB_FLOWS.e[2], !s2.includes('berita-contoh-draf'))
  }

  // (g) Pendaftaran seperti pengguna: isi formulir landing di browser (bukan POST langsung), lalu panel admin.
  {
    const S = SECTION.g
    const nama = `Pengisi Formulir ${tag}`
    const email = `formulir-${tag}@e2e-test.example`
    await page.goto(`${BASE}/daftar`)
    await page.waitFor('(() => { const el = document.querySelector("input[name=nama]"); return !!el && Object.keys(el).some((k) => k.startsWith("__reactProps")) })()', 15_000)
    page.clearRequests()
    await page.fill('input[name=nama]', nama)
    await page.fill('input[name=email]', email)
    await page.fill('input[name=institusi]', 'Universitas Formulir E2E')
    await page.eval('(() => { const c = document.querySelector("input[name=persetujuan]"); if (c && !c.checked) c.click(); return true })()')
    await page.clickButton('Kirim pendaftaran')
    const success = await page.waitFor('/Pendaftaran diterima/.test(document.body.innerText)', 15_000)
    const post = page.requests().find((q) => q.method === 'POST' && new URL(q.url).pathname === '/api/public/registrations')
    const [rows] = await conn.query(
      "SELECT r.id FROM registrations r JOIN members m ON m.id = r.anggota_id WHERE m.email = ? AND r.status = 'Pending' AND m.status = 'Pending'",
      [email],
    )
    const regId = rows[0]?.id
    record(S, DB_FLOWS.g[0], success && post?.status === 200 && !!regId, `POST ${post ? post.status : 'TIDAK TERKIRIM'}; baris ${regId ? 'ada' : 'tidak ada'}`)

    // Sesi admin superadmin dari (c) masih aktif di browser ini.
    await page.goto(`${BASE}/admin/pendaftaran?status=Pending`)
    const listed = await page.waitFor(
      `[...document.querySelectorAll('table.adm-table tbody tr')].some((tr) => tr.innerText.includes(${JSON.stringify(nama)}) && tr.innerText.includes('Menunggu'))`,
      15_000,
    )
    record(S, DB_FLOWS.g[1], listed)
    let approved = false
    if (listed) {
      await page.eval(`[...document.querySelectorAll('table.adm-table tbody tr a')].find((a) => a.textContent.trim() === ${JSON.stringify(nama)})?.click()`)
      await page.waitFor(`location.pathname === ${JSON.stringify(`/admin/pendaftaran/${regId}`)}`, 15_000)
      await page.clickButton('Setujui')
      await page.clickButton('Ya, setujui dan terbitkan Member ID')
      approved = await page.waitFor('/Member ID terbit: \\S+/.test(document.body.innerText)')
      const [m] = await conn.query("SELECT COUNT(*) AS n FROM members WHERE email = ? AND status = 'Active' AND member_id IS NOT NULL", [email])
      approved = approved && Number(m[0]?.n) === 1
    }
    record(S, DB_FLOWS.g[2], approved)
  }

  // (h) Tema admin: default terang walau OS gelap, toggle + ingat pilihan, tanpa kilatan (R11).
  {
    const S = SECTION.h
    const LIGHT_BG = 'rgb(241, 233, 228)'
    const DARK_BG = 'rgb(37, 0, 1)'
    const state = () =>
      page.eval(`JSON.stringify({ t: document.documentElement.getAttribute('data-theme'), bg: getComputedStyle(document.querySelector('.adm')).backgroundColor, first: window.__themeAtFirstAdm ?? null })`).then(JSON.parse)
    // Struktur anti-kilatan: skrip tema muncul di HTML server sebelum markup .adm.
    // Skrip tema sinkron (tanpa async/defer) harus berada sebelum markup .adm.
    const scriptFirst = (t) => {
      const m = /<script[^>]*src="\/admin-theme\.js"[^>]*>/.exec(t)
      return !!m && !/\b(async|defer)\b/.test(m[0]) && m.index < t.indexOf('class="adm"')
    }
    const htmlLogin = await http('GET', '/admin/login')
    const lsc = await http('POST', '/api/admin/login', { headers: { origin: BASE }, body: { email: creds.superEmail, password: creds.superPw } })
    const htmlPanel = await http('GET', '/admin', { cookie: cookieFrom(lsc.headers.getSetCookie?.() ?? []) })
    record(S, DB_FLOWS.h[0], scriptFirst(htmlLogin.text) && htmlPanel.status === 200 && scriptFirst(htmlPanel.text), `login ${scriptFirst(htmlLogin.text)}; panel ${htmlPanel.status} ${scriptFirst(htmlPanel.text)}`)

    // OS gelap + penyimpanan kosong (kunjungan pertama). Catat tema saat elemen .adm PERTAMA kali ada di DOM.
    await page.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] })
    await page.cdp('Page.addScriptToEvaluateOnNewDocument', {
      source: `new MutationObserver((_, o) => { const el = document.querySelector('.adm'); if (el) { window.__themeAtFirstAdm = document.documentElement.getAttribute('data-theme') || 'tidak ada'; o.disconnect() } }).observe(document, { childList: true, subtree: true })`,
    })
    await page.goto(`${BASE}/admin/login`)
    await page.eval(`(() => { try { localStorage.removeItem('inapr-admin-theme') } catch {} return true })()`)
    await page.goto(`${BASE}/admin/login`)
    const osDark = await page.eval(`matchMedia('(prefers-color-scheme: dark)').matches`)
    const s1 = await state()
    await page.goto(`${BASE}/admin`)
    await page.waitFor('[...document.querySelectorAll("button")].some((b) => b.textContent.includes("Tema gelap"))')
    const s2 = await state()
    const pressed0 = await page.eval(`[...document.querySelectorAll('button')].find((b) => b.textContent.includes('Tema gelap'))?.getAttribute('aria-pressed')`)
    record(
      S,
      DB_FLOWS.h[1],
      osDark && s1.t === 'light' && s1.bg === LIGHT_BG && s1.first === 'light' && s2.t === 'light' && s2.bg === LIGHT_BG && pressed0 === 'false',
      `OS gelap=${osDark}; login ${s1.t}/${s1.bg}/awal ${s1.first}; panel ${s2.t}/${s2.bg}; aria-pressed=${pressed0}`,
    )

    // Toggle -> gelap, tersimpan.
    await page.waitFor(`(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.includes('Tema gelap')); return !!b && Object.keys(b).some((k) => k.startsWith('__reactProps')) })()`)
    await page.eval(`[...document.querySelectorAll('button')].find((b) => b.textContent.includes('Tema gelap')).click()`)
    await page.waitFor(`document.documentElement.getAttribute('data-theme') === 'dark'`, 5000)
    const s3 = await state()
    const pressed1 = await page.eval(`[...document.querySelectorAll('button')].find((b) => b.textContent.includes('Tema gelap'))?.getAttribute('aria-pressed')`)
    const stored = await page.eval(`(() => { try { return localStorage.getItem('inapr-admin-theme') } catch { return 'galat' } })()`)
    record(S, DB_FLOWS.h[2], s3.t === 'dark' && s3.bg === DARK_BG && pressed1 === 'true' && stored === 'dark', `${s3.t}/${s3.bg}; aria-pressed=${pressed1}; tersimpan=${stored}`)

    // Muat ulang (keras): gelap sejak elemen admin pertama ada; login juga gelap. Lalu kembalikan ke terang.
    await page.goto(`${BASE}/admin`)
    await page.waitFor('document.querySelector(".adm")')
    const s4 = await state()
    await page.goto(`${BASE}/admin/login`)
    const s5 = await state()
    await page.goto(`${BASE}/admin`)
    await page.waitFor(`(() => { const b = [...document.querySelectorAll('button')].find((x) => x.textContent.includes('Tema gelap')); return !!b && b.getAttribute('aria-pressed') === 'true' && Object.keys(b).some((k) => k.startsWith('__reactProps')) })()`)
    await page.eval(`[...document.querySelectorAll('button')].find((b) => b.textContent.includes('Tema gelap')).click()`)
    const back = await page.waitFor(`document.documentElement.getAttribute('data-theme') === 'light' && localStorage.getItem('inapr-admin-theme') === 'light'`, 5000)
    await page.cdp('Emulation.setEmulatedMedia', { features: [] })
    record(
      S,
      DB_FLOWS.h[3],
      s4.first === 'dark' && s4.t === 'dark' && s4.bg === DARK_BG && s5.first === 'dark' && s5.bg === DARK_BG && back,
      `panel awal ${s4.first}/${s4.bg}; login awal ${s5.first}/${s5.bg}; kembali terang=${back}`,
    )
  }

  // (i) Landing (R13): tema default terang walau OS gelap + toggle tanpa kilatan; kolom jebakan formulir ditangani SERVER.
  {
    const S = SECTION.i
    const LIGHT_BG = 'rgb(241, 233, 228)'
    const DARK_BG = 'rgb(37, 0, 1)'
    const themeState = () =>
      page
        .eval(
          `JSON.stringify({ t: document.documentElement.getAttribute('data-theme'), first: window.__landingThemeAtBody ?? null, bg: getComputedStyle(document.body).backgroundColor, os: matchMedia('(prefers-color-scheme: dark)').matches, saved: (() => { try { return localStorage.getItem('inapr-theme') } catch { return 'galat' } })() })`,
        )
        .then(JSON.parse)
    const loaded = 'document.readyState === "complete"'
    const toggle = `[...document.querySelectorAll('button[aria-pressed]')].find((b) => /mode (gelap|terang)/i.test(b.getAttribute('aria-label') || ''))`
    const toggleReady = `(() => { const b = ${toggle}; return !!b && Object.keys(b).some((k) => k.startsWith('__reactProps')) })()`
    try {
      await page.cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'dark' }] })
      // Catat tema saat <body> PERTAMA kali ada di DOM (sebelum paint isi): bukti tanpa kilatan.
      await page.cdp('Page.addScriptToEvaluateOnNewDocument', {
        source: `new MutationObserver((_, o) => { if (document.body) { window.__landingThemeAtBody = document.documentElement.getAttribute('data-theme') || 'tidak ada'; o.disconnect() } }).observe(document, { childList: true, subtree: true })`,
      })
      await page.goto(`${BASE}/`)
      await page.waitFor(loaded)
      await page.eval(`(() => { try { localStorage.removeItem('inapr-theme') } catch {} return true })()`)
      const first = []
      for (const p of ['/', '/daftar']) {
        await page.goto(`${BASE}${p}`)
        await page.waitFor(loaded)
        first.push([p, await themeState()])
      }
      record(
        S,
        DB_FLOWS.i[0],
        first.every(([, x]) => x.os && x.t === 'light' && x.first === 'light' && x.bg === LIGHT_BG && x.saved === null),
        first.map(([p, x]) => `${p} OS gelap=${x.os} ${x.t}/awal ${x.first}/${x.bg}/simpan ${x.saved}`).join('; '),
      )

      const ready1 = await page.waitFor(toggleReady)
      const pressed0 = ready1 ? await page.eval(`${toggle}.getAttribute('aria-pressed')`) : 'tombol tidak ada'
      if (ready1) await page.eval(`${toggle}.click()`)
      const dark = ready1 && (await page.waitFor(`document.documentElement.getAttribute('data-theme') === 'dark'`, 5000))
      const pressed1 = ready1 ? await page.eval(`${toggle}.getAttribute('aria-pressed')`) : '-'
      await page.goto(`${BASE}/`)
      await page.waitFor(loaded)
      const after = await themeState()
      // Kembalikan ke terang agar langkah berikutnya tidak terpengaruh.
      let back = false
      if (await page.waitFor(toggleReady)) {
        await page.eval(`${toggle}.click()`)
        back = await page.waitFor(`document.documentElement.getAttribute('data-theme') === 'light' && localStorage.getItem('inapr-theme') === 'light'`, 5000)
      }
      record(
        S,
        DB_FLOWS.i[1],
        dark && pressed0 === 'false' && pressed1 === 'true' && after.t === 'dark' && after.first === 'dark' && after.bg === DARK_BG && after.saved === 'dark' && back,
        `aria-pressed ${pressed0} -> ${pressed1}; muat ulang ${after.t}/awal ${after.first}/${after.bg}/simpan ${after.saved}; kembali terang=${back}`,
      )
    } finally {
      await page.cdp('Emulation.setEmulatedMedia', { features: [] }).catch(() => {})
    }

    // Formulir lewat browser. Tiap kiriman memakai IP uji sendiri (header x-forwarded-for via CDP) agar tidak berbagi
    // kuota rate limit IP dengan (g); pembungkus fetch mencatat badan + jawaban JSON yang benar-benar dikirim landing.
    const submitForm = async ({ nama, email, honeypot }) => {
      await page.cdp('Network.setExtraHTTPHeaders', { headers: { 'x-forwarded-for': nextIp() } })
      try {
        await page.goto(`${BASE}/daftar`)
        await page.waitFor('(() => { const el = document.querySelector("input[name=nama]"); return !!el && Object.keys(el).some((k) => k.startsWith("__reactProps")) })()', 15_000)
        await page.eval(
          `(() => { const f = window.fetch; window.__posts = []; window.fetch = async (u, i) => { const r = await f(u, i); if (i && i.method === 'POST') { let j = null; try { j = await r.clone().json() } catch {} window.__posts.push({ body: JSON.parse(i.body), status: r.status, json: j }) } return r }; return true })()`,
        )
        page.clearRequests()
        await page.fill('input[name=nama]', nama)
        await page.fill('input[name=email]', email)
        await page.fill('input[name=institusi]', 'Universitas Jebakan E2E')
        const hpField = await page.eval('!!document.querySelector("input[name=isian_q7x2k]")')
        if (honeypot) await page.fill('input[name=isian_q7x2k]', honeypot)
        await page.eval('(() => { const c = document.querySelector("input[name=persetujuan]"); if (c && !c.checked) c.click(); return true })()')
        await page.clickButton('Kirim pendaftaran')
        const success = await page.waitFor('/Pendaftaran diterima/.test(document.body.innerText)', 15_000)
        await sleep(300)
        const posts = page.requests().filter((q) => q.method === 'POST' && new URL(q.url).pathname === '/api/public/registrations')
        const sent = JSON.parse(await page.eval('JSON.stringify(window.__posts || [])'))
        return { success, posts, sent, hpField }
      } finally {
        await page.cdp('Network.setExtraHTTPHeaders', { headers: {} }).catch(() => {})
      }
    }
    const regCount = async () => Number((await conn.query('SELECT COUNT(*) AS n FROM registrations'))[0][0].n)
    const memberCount = async (email) => Number((await conn.query('SELECT COUNT(*) AS n FROM members WHERE email = ?', [email]))[0][0].n)

    const HP = `Jl. Jebakan ${tag} No. 1`
    const hpNama = `Pengisi Jebakan ${tag}`
    const hpEmail = `jebakan-${tag}@e2e-test.example`
    const regBefore = await regCount()
    const logBefore = (server?.logText?.() ?? '').length
    const h = await submitForm({ nama: hpNama, email: hpEmail, honeypot: HP })
    const regAfter = await regCount()
    const hpMembers = await memberCount(hpEmail)
    record(
      S,
      DB_FLOWS.i[2],
      h.hpField && h.success && h.posts.length === 1 && h.posts[0].status === 200 && h.sent.length === 1 && h.sent[0].body?.alamat_web === HP && h.sent[0].json?.ok === true && regAfter === regBefore && hpMembers === 0,
      `kolom ada=${h.hpField}; POST ${h.posts.length}x ${h.posts.map((q) => q.status).join(',')}; alamat_web terkirim=${h.sent[0]?.body?.alamat_web === HP}; jawaban ok=${h.sent[0]?.json?.ok}; registrations ${regBefore} -> ${regAfter}; members email=${hpMembers}`,
    )
    // Log ditulis sebelum jawaban (yang ditunda ±400 ms); beri waktu stdout tersalur.
    let newLog = ''
    for (let k = 0; k < 15; k++) {
      newLog = (server?.logText?.() ?? '').slice(logBefore)
      if (/registrations tolak: kolom jebakan \(honeypot\) terisi/.test(newLog)) break
      await sleep(200)
    }
    const logged = /registrations tolak: kolom jebakan \(honeypot\) terisi/.test(newLog)
    const leaked = [hpNama, hpEmail, HP, tag].filter((v) => newLog.includes(v))
    record(S, DB_FLOWS.i[3], logged && leaked.length === 0, `tercatat=${logged}; data pribadi di log=${leaked.length}`)

    const nNama = `Pengisi Normal ${tag}`
    const nEmail = `normal-${tag}@e2e-test.example`
    const n = await submitForm({ nama: nNama, email: nEmail, honeypot: '' })
    const [rows] = await conn.query(
      "SELECT r.id FROM registrations r JOIN members m ON m.id = r.anggota_id WHERE m.email = ? AND r.status = 'Pending' AND m.status = 'Pending'",
      [nEmail],
    )
    const regFinal = await regCount()
    record(
      S,
      DB_FLOWS.i[4],
      n.success && n.posts.length === 1 && n.posts[0].status === 200 && n.sent[0]?.body?.alamat_web === '' && n.sent[0]?.json?.ok === true && rows.length === 1 && regFinal === regAfter + 1,
      `POST ${n.posts.length}x ${n.posts.map((q) => q.status).join(',')}; alamat_web kosong=${n.sent[0]?.body?.alamat_web === ''}; baris Pending=${rows.length}; registrations ${regAfter} -> ${regFinal}`,
    )
  }

  // (f)
  {
    const S = SECTION.f
    // Peran: pengurus (sesi lewat API login) -> halaman superadmin me-redirect ke /admin.
    const lp = await http('POST', '/api/admin/login', { headers: { origin: ORIGIN }, body: { email: creds.pengurusEmail, password: creds.pengurusPw } })
    const pCookie = cookieFrom(lp.headers.getSetCookie?.() ?? [])
    // Halaman superadmin: dialihkan ke /admin (307) atau, bila pengalihan terjadi saat streaming, tanpa data superadmin.
    const superOnly = [
      ['/admin/akun', (t) => t.includes(creds.superEmail)],
      ['/admin/pengaturan-nomor', (t) => /Penghitung terakhir/.test(t)],
      ['/admin/audit-log', (t) => /<table/i.test(t)],
    ]
    const denied = []
    for (const [p, leaks] of superOnly) {
      const r = await http('GET', p, { cookie: pCookie })
      const loc = r.headers.get('location') || ''
      const redirected = [303, 307, 308].includes(r.status) && new URL(loc, BASE).pathname === '/admin'
      if (!redirected && leaks(r.text)) denied.push(`${p}:${r.status}`)
    }
    const pAllowed = await http('GET', '/admin/anggota', { cookie: pCookie })
    record(S, DB_FLOWS.f[0], lp.status === 200 && !!pCookie && denied.length === 0 && pAllowed.status === 200, denied.join(' '))

    // Logout mencabut sesi.
    const ls = await http('POST', '/api/admin/login', { headers: { origin: ORIGIN }, body: { email: creds.superEmail, password: creds.superPw } })
    const sCookie = cookieFrom(ls.headers.getSetCookie?.() ?? [])
    const me1 = await http('GET', '/api/admin/me', { cookie: sCookie })
    const [before] = await conn.query('SELECT COUNT(*) AS n FROM admin_sessions s JOIN admins a ON a.id = s.admin_id WHERE a.email = ?', [creds.superEmail])
    const out = await http('POST', '/api/admin/logout', { headers: { origin: ORIGIN }, cookie: sCookie })
    const me2 = await http('GET', '/api/admin/me', { cookie: sCookie })
    const [after] = await conn.query('SELECT COUNT(*) AS n FROM admin_sessions s JOIN admins a ON a.id = s.admin_id WHERE a.email = ?', [creds.superEmail])
    record(
      S,
      DB_FLOWS.f[1],
      me1.status === 200 && out.status === 200 && me2.status === 401 && Number(after[0]?.n) === Number(before[0]?.n) - 1,
      `me ${me1.status} -> logout ${out.status} -> me ${me2.status}; sesi ${before[0]?.n} -> ${after[0]?.n}`,
    )

    // Browser: tombol Keluar.
    await page.goto(`${BASE}/admin`)
    await page.waitFor('[...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "Keluar")')
    const startPath = await page.eval('location.pathname').catch(() => '?')
    const nKeluar = await page.eval('[...document.querySelectorAll("button")].filter((b) => b.textContent.trim() === "Keluar").length').catch(() => '?')
    page.clearRequests()
    const clicked = await page.clickButton('Keluar')
    const atLogin = await page.waitFor('location.pathname === "/admin/login"')
    const diagF1 = atLogin
      ? ''
      : `DIAG start=${startPath} tombol=${nKeluar} klik=${clicked} url=${await page.eval('location.pathname').catch(() => '?')} ` +
        `req=${page.requests().map((q) => `${q.method} ${new URL(q.url).pathname}`).filter((s) => /\/(api|admin)/.test(s)).slice(0, 8).join(',')} ` +
        `err="${await page.eval('[...document.querySelectorAll(".adm-error")].map((e) => e.textContent).join("|")').catch(() => '?')}"`
    await page.goto(`${BASE}/admin`)
    const again = await page.waitFor('location.pathname === "/admin/login"')
    record(S, DB_FLOWS.f[2], atLogin && again, diagF1 + (again ? '' : ` DIAG2 url=${await page.eval('location.pathname').catch(() => '?')}`))
  }

  // (j) Email & lupa kata sandi (R15). SMTP TIRUAN lokal; tidak ada email keluar.
  {
    const S = SECTION.j
    const J = DB_FLOWS.j
    if (!smtp) {
      for (const n of J) skip(S, n, 'TIDAK DIJALANKAN: SMTP tiruan gagal dijalankan')
    } else {
      const rcpt = (addr) => (m) => m.rcptTo.includes(addr)
      const outboxStatus = async (addr, want, ms = 8000) => {
        const end = Date.now() + ms
        let st = ''
        while (Date.now() < end) {
          const [r] = await conn.query('SELECT status FROM email_outbox WHERE penerima = ? ORDER BY id DESC LIMIT 1', [addr])
          st = r[0]?.status ?? ''
          if (st === want) return st
          await sleep(200)
        }
        return st
      }
      const newPending = async (nama, email) => {
        const year = new Date(Date.now() + 7 * 3600_000).getUTCFullYear()
        await http('POST', '/api/public/registrations', {
          headers: { origin: ORIGIN },
          body: { nama, email, institusi: 'Universitas Email E2E', tahun_daftar: year, persetujuan_privasi: true },
        })
        const [rows] = await conn.query("SELECT r.id FROM registrations r JOIN members m ON m.id = r.anggota_id WHERE m.email = ? AND r.status = 'Pending'", [email])
        return rows[0]?.id
      }
      const approveInBrowser = async (regId) => {
        await page.goto(`${BASE}/admin/pendaftaran/${regId}`)
        await page.clickButton('Setujui')
        await page.clickButton('Ya, setujui dan terbitkan Member ID')
        return page.waitFor('/Member ID terbit: \\S+/.test(document.body.innerText)')
      }
      const restartSmtp = async () => {
        smtp = await startFakeSmtp({ port: smtpPort })
      }

      // j0: email dari persetujuan (c).
      {
        const email = `pemohon-${tag}@e2e-test.example`
        const [m] = await conn.query('SELECT member_id FROM members WHERE email = ?', [email])
        const memberId = m[0]?.member_id ?? ''
        const got = await smtp.waitFor(rcpt(email), 8000)
        const html = got ? got.raw : ''
        record(
          S,
          J[0],
          !!got && !!memberId && got.text.includes(memberId) && got.rcptTo.length === 1 && /multipart\/alternative/.test(got.headers['content-type']?.[0] ?? '') && !/<img|src=/i.test(html) && (await outboxStatus(email, 'sent')) === 'sent',
          got ? `rcpt=${got.rcptTo.length}` : 'email tidak tertangkap',
        )
      }

      await loginViaForm(page, BASE, creds.superEmail, creds.superPw)
      await page.waitFor('location.pathname === "/admin"')

      // j1: tolak di panel + nama ber-CR/LF.
      {
        const email = `tolak-${tag}@e2e-test.example`
        const year = new Date(Date.now() + 7 * 3600_000).getUTCFullYear()
        const [mi] = await conn.query("INSERT INTO members (nama, email, institusi, tahun_daftar, status) VALUES (?, ?, 'X', ?, 'Pending')", [
          `Ditolak ${tag}\r\nBcc: korban-${tag}@e2e-test.example\r\nSubject: palsu`,
          email,
          year,
        ])
        const [ri] = await conn.query("INSERT INTO registrations (anggota_id, status, persetujuan_privasi_at) VALUES (?, 'Pending', UTC_TIMESTAMP())", [mi.insertId])
        const alasan = `Bukti bayar <b>tidak</b> terbaca ${tag}`
        await page.goto(`${BASE}/admin/pendaftaran/${ri.insertId}`)
        await page.waitFor('document.querySelector("#alasan")')
        await page.fill('#alasan', alasan)
        await page.clickButton('Tolak')
        await page.clickButton('Ya, tolak pendaftaran')
        const done = await page.waitFor('/Pendaftaran ditolak/.test(document.body.innerText)')
        const got = await smtp.waitFor(rcpt(email), 8000)
        const injected = smtp.messages.some((x) => x.rcptTo.some((a) => a.startsWith('korban-')))
        record(
          S,
          J[1],
          done && !!got && got.text.includes(alasan) && got.raw.includes('&lt;b&gt;tidak&lt;/b&gt;') && got.rcptTo.length === 1 && !got.headers.bcc && got.headers.subject.length === 1 && !injected,
          got ? `bcc=${!!got.headers.bcc}; subject=${got.headers.subject.length}; injeksi=${injected}` : 'email tidak tertangkap',
        )
      }

      // j2: SMTP mati -> aksi tetap sukses -> failed -> flush -> sent.
      {
        const email = `mati-${tag}@e2e-test.example`
        const regId = await newPending(`Pemohon Mati ${tag}`, email)
        await smtp.close()
        const ok = await approveInBrowser(regId)
        const failed = await outboxStatus(email, 'failed')
        await restartSmtp()
        // Asinkron (bukan spawnSync): SMTP tiruan hidup di proses ini dan harus tetap melayani selama flush berjalan.
        const flush = await runNode(['--conditions=react-server', '--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', 'scripts/mail-flush.mjs'], {
          ...process.env,
          DB_NAME: TEST_DB,
          ...smtpEnv(),
        })
        const sent = await outboxStatus(email, 'sent', 3000)
        const got = await smtp.waitFor(rcpt(email), 5000)
        const out = `${flush.stdout ?? ''}${flush.stderr ?? ''}`
        record(
          S,
          J[2],
          ok && failed === 'failed' && flush.status === 0 && /terkirim=[1-9]/.test(out) && !out.includes('@') && sent === 'sent' && !!got,
          `aksi=${ok}; antrean=${failed}; flush exit=${flush.status} ${/terkirim=\d+/.exec(out)?.[0] ?? ''}; akhir=${sent}`,
        )
      }

      // j3 + j4: antrean & Kirim ulang.
      {
        const nama = `Pemohon Ulang ${tag}`
        const email = `ulang-${tag}@e2e-test.example`
        const regId = await newPending(nama, email)
        await smtp.close()
        await approveInBrowser(regId)
        const failed = await outboxStatus(email, 'failed')
        await restartSmtp()
        const [mm] = await conn.query('SELECT member_id FROM members WHERE email = ?', [email])
        const memberId = mm[0]?.member_id ?? '??'
        await page.goto(`${BASE}/admin/antrean-email?status=failed`)
        const listed = await page.waitFor(`[...document.querySelectorAll('table.adm-table tbody tr')].some((tr) => tr.innerText.includes('Gagal') && tr.innerText.includes('ul***@e2e-test.example'))`)
        const body = await page.text()
        const noContent = !body.includes(memberId) && !body.includes('Simpan Member ID') && !body.includes(email)
        const lp = await http('POST', '/api/admin/login', { headers: { origin: ORIGIN }, body: { email: creds.pengurusEmail, password: creds.pengurusPw } })
        const pr = await http('GET', '/admin/antrean-email', { cookie: cookieFrom(lp.headers.getSetCookie?.() ?? []) })
        const pDenied = ([303, 307, 308].includes(pr.status) && new URL(pr.headers.get('location') || '/', BASE).pathname === '/admin') || !pr.text.includes('e2e-test.example')
        record(S, J[3], failed === 'failed' && listed && noContent && pDenied, `antrean=${failed}; tampil=${listed}; tanpa isi=${noContent}; pengurus ${pr.status}`)

        await page.clickButton('Kirim ulang')
        await page.clickButton('Ya, kirim ulang')
        const resent = await page.waitFor('/Email terkirim\\./.test(document.body.innerText)')
        const got = await smtp.waitFor(rcpt(email), 5000)
        const [au] = await conn.query("SELECT COUNT(*) AS n FROM audit_log WHERE aksi = 'email.resend' AND detail LIKE 'kirim ulang manual: sent%'")
        record(S, J[4], resent && !!got && got.text.includes(memberId) && Number(au[0]?.n) >= 1 && (await outboxStatus(email, 'sent', 2000)) === 'sent')
      }

      // j5: lupa sandi, jawaban identik.
      let token = ''
      {
        const ask = async (email) => {
          const t0 = Date.now()
          const r = await http('POST', '/api/admin/lupa-sandi', { headers: { origin: ORIGIN }, body: { email } })
          return { status: r.status, text: r.text, ms: Date.now() - t0 }
        }
        const n0 = smtp.messages.length
        const known = await ask(creds.pengurusEmail)
        const unknown = await ask(`tidak-ada-${tag}@e2e-test.example`)
        const got = await smtp.waitFor(rcpt(creds.pengurusEmail), 8000)
        token = /\/admin\/atur-ulang\/([A-Za-z0-9_-]{43})/.exec(got?.text ?? '')?.[1] ?? ''
        const onlyKnown = smtp.messages.slice(n0).every((m) => m.rcptTo.includes(creds.pengurusEmail))
        const same = known.status === 200 && unknown.status === 200 && known.text === unknown.text
        const timing = Math.abs(known.ms - unknown.ms) < 350 && known.ms >= 650 && unknown.ms >= 650
        const [rows] = await conn.query('SELECT token_hash FROM admin_password_resets')
        const hashOnly = rows.length >= 1 && rows.every((r) => r.token_hash !== token)
        record(S, J[4 + 1], same && timing && !!token && onlyKnown && hashOnly && got.text.includes(`${BASE}/admin/atur-ulang/`), `status ${known.status}/${unknown.status}; isi sama=${known.text === unknown.text}; durasi ${known.ms}/${unknown.ms} ms; token=${token ? 'ada' : 'tidak'}`)
      }

      // j6: atur ulang.
      {
        const lp = await http('POST', '/api/admin/login', { headers: { origin: ORIGIN }, body: { email: creds.pengurusEmail, password: creds.pengurusPw } })
        const oldCookie = cookieFrom(lp.headers.getSetCookie?.() ?? [])
        const pageOk = await http('GET', `/admin/atur-ulang/${token}`)
        const wrong = await http('POST', '/api/admin/atur-ulang', { headers: { origin: ORIGIN }, body: { token: 'x'.repeat(43), baru: 'Kuda-Biru-Lompat-E2E', konfirmasi: 'Kuda-Biru-Lompat-E2E' } })
        const weak = await http('POST', '/api/admin/atur-ulang', { headers: { origin: ORIGIN }, body: { token, baru: 'password123', konfirmasi: 'password123' } })
        const [still] = await conn.query('SELECT COUNT(*) AS n FROM admin_password_resets WHERE dipakai_pada IS NULL')
        const newPw = `Baru-${randomBytes(12).toString('base64url')}`
        await page.goto(`${BASE}/admin/atur-ulang/${token}`)
        await page.waitFor('document.querySelector("#reset-baru")')
        await page.fill('#reset-baru', newPw)
        await page.fill('#reset-konfirmasi', newPw)
        await page.clickButton('Simpan kata sandi baru')
        const done = await page.waitFor('/Kata sandi diperbarui/.test(document.body.innerText)')
        const me = await http('GET', '/api/admin/me', { cookie: oldCookie })
        const [sess] = await conn.query('SELECT COUNT(*) AS n FROM admin_sessions s JOIN admins a ON a.id = s.admin_id WHERE a.email = ?', [creds.pengurusEmail])
        const reuse = await http('POST', '/api/admin/atur-ulang', { headers: { origin: ORIGIN }, body: { token, baru: `${newPw}x`, konfirmasi: `${newPw}x` } })
        const login = await http('POST', '/api/admin/login', { headers: { origin: ORIGIN }, body: { email: creds.pengurusEmail, password: newPw } })
        if (login.status === 200) creds.pengurusPw = newPw
        record(
          S,
          J[6],
          pageOk.status === 200 && /Kata sandi baru/.test(pageOk.text) && wrong.status === 400 && wrong.json?.code === 'invalid_token' &&
            weak.status === 400 && weak.json?.field === 'baru' && Number(still[0]?.n) === 1 && done && me.status === 401 && Number(sess[0]?.n) === 0 &&
            reuse.status === 400 && reuse.json?.code === 'invalid_token' && login.status === 200,
          `halaman ${pageOk.status}; salah ${wrong.status}; lemah ${weak.status}; token tetap=${still[0]?.n}; browser=${done}; me lama ${me.status}; sesi=${sess[0]?.n}; ulang ${reuse.status}; login ${login.status}`,
        )
      }

      // j7: kedaluwarsa.
      {
        const n0 = smtp.messages.length
        const r = await http('POST', '/api/admin/lupa-sandi', { headers: { origin: ORIGIN }, body: { email: creds.pengurusEmail } })
        const got = await smtp.waitFor((m) => smtp.messages.indexOf(m) >= n0 && m.rcptTo.includes(creds.pengurusEmail), 8000)
        const t2 = /\/admin\/atur-ulang\/([A-Za-z0-9_-]{43})/.exec(got?.text ?? '')?.[1] ?? ''
        await conn.query('UPDATE admin_password_resets SET kedaluwarsa = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 MINUTE) WHERE dipakai_pada IS NULL')
        const pg = await http('GET', `/admin/atur-ulang/${t2}`)
        const api = await http('POST', '/api/admin/atur-ulang', { headers: { origin: ORIGIN }, body: { token: t2, baru: 'Kuda-Biru-Lompat-E2E', konfirmasi: 'Kuda-Biru-Lompat-E2E' } })
        record(S, J[7], r.status === 200 && !!t2 && /tidak valid, sudah kedaluwarsa/.test(pg.text) && !/id="reset-baru"/.test(pg.text) && api.status === 400 && api.json?.code === 'invalid_token', `token=${t2 ? 'ada' : 'tidak'}; api ${api.status}`)
        token = `${token}|${t2}`
      }

      // j8: log server.
      {
        await sleep(300)
        const log = server?.logText?.() ?? ''
        const tokens = token.split('|').filter(Boolean)
        const leaks = [/[A-Za-z0-9._%+-]+@e2e-test\.example/.test(log) ? 'email' : '', ...tokens.map((t) => (log.includes(t) ? 'token' : ''))].filter(Boolean)
        record(S, J[8], leaks.length === 0 && /email terkirim/.test(log), leaks.join(',') || 'bersih')
      }
    }
  }

  // (k) Unggah bukti bayar (R16): formulir /daftar + berkas di browser -> Pending -> admin membuka bukti -> setujui.
  {
    const S = SECTION.k
    const K = DB_FLOWS.k
    if (!uploadDir || !fixturesDir) {
      for (const n of K) skip(S, n, 'TIDAK DIJALANKAN: folder unggah uji gagal dibuat')
    } else {
      const ORIGIN = BASE
      const png = fx.makePng({ width: 8, height: 8, rgb: [10, 120, 200] })
      const pngPath = path.join(fixturesDir, 'bukti-asli-rahasia.png')
      const fakePath = path.join(fixturesDir, 'palsu-rahasia.png')
      await writeFile(pngPath, png)
      await writeFile(fakePath, 'ini teks biasa, bukan gambar <script>alert(1)</script>')
      const setFile = async (abs) => {
        const r = await page.cdp('Runtime.evaluate', { expression: 'document.querySelector("input[name=bukti_berkas]")' })
        if (!r?.result?.objectId) return false
        await page.cdp('DOM.enable')
        await page.cdp('DOM.setFileInputFiles', { files: [abs], objectId: r.result.objectId })
        return true
      }
      const openForm = async (nama, email) => {
        await page.goto(`${BASE}/daftar`)
        await page.waitFor('(() => { const el = document.querySelector("input[name=bukti_berkas]"); return !!el && Object.keys(el).some((k) => k.startsWith("__reactProps")) })()', 15_000)
        page.clearRequests()
        await page.fill('input[name=nama]', nama)
        await page.fill('input[name=email]', email)
        await page.fill('input[name=institusi]', 'Universitas Unggah E2E')
        await page.eval('(() => { const c = document.querySelector("input[name=persetujuan]"); if (c && !c.checked) c.click(); return true })()')
      }
      const posts = () => page.requests().filter((q) => q.method === 'POST')
      const pathOf = (q) => new URL(q.url).pathname

      // k0: formulir + berkas.
      const nama = `Pengunggah E2E ${tag}`
      const email = `unggah-${tag}@e2e-test.example`
      await openForm(nama, email)
      const setOk = await setFile(pngPath)
      const shown = await page.waitFor('/Berkas dipilih: bukti-asli-rahasia\\.png/.test(document.body.innerText)', 5000)
      await page.clickButton('Kirim pendaftaran')
      const success = await page.waitFor('/Pendaftaran diterima/.test(document.body.innerText)', 20_000)
      const ps = posts()
      const iu = ps.findIndex((q) => pathOf(q) === '/api/public/uploads')
      const ir = ps.findIndex((q) => pathOf(q) === '/api/public/registrations')
      const [rows] = await conn.query(
        `SELECT r.id AS reg, u.id AS up, u.mime, u.ukuran, u.path FROM registrations r
           JOIN members m ON m.id = r.anggota_id JOIN uploads u ON u.registration_id = r.id
          WHERE m.email = ? AND r.status = 'Pending' AND u.status = 'linked'`,
        [email],
      )
      const row = rows[0]
      record(
        S,
        K[0],
        setOk && shown && success && iu >= 0 && ir > iu && ps[iu].status === 200 && ps[ir].status === 200 && rows.length === 1 && row.mime === 'image/png' && Number(row.ukuran) === png.length,
        `berkas=${setOk && shown}; uploads ${ps[iu]?.status ?? '-'}; registrations ${ps[ir]?.status ?? '-'}; tertaut ${rows.length}`,
      )
      const regId = row?.reg
      const upId = row?.up ?? ''

      // k1: di disk, nama acak; tidak tersaji publik.
      {
        const abs = row ? path.join(uploadDir, ...row.path.split('/')) : ''
        const onDisk = !!row && existsSync(abs) && /^[0-9a-f]{2}\/[0-9a-f]{32}\.png$/.test(row.path) && !row.path.includes('rahasia')
        const probes = row ? [`/${row.path}`, `/uploads/${row.path}`, `/landing/${row.path}`, `/api/public/uploads/${upId}`, `/_next/static/${row.path}`] : []
        const leaks = []
        for (const p of probes) {
          const r = await fetch(`${BASE}${p}`, { redirect: 'manual' })
          const ct = r.headers.get('content-type') || ''
          if (r.status === 200 && ct.startsWith('image/')) leaks.push(p)
          await r.arrayBuffer().catch(() => {})
        }
        record(S, K[1], onDisk && leaks.length === 0, leaks.join(', ') || (onDisk ? 'acak, tidak tersaji' : 'berkas tidak ada'))
      }

      // k2: panel admin -> "Lihat bukti" -> browser membuka gambar.
      await loginViaForm(page, BASE, creds.superEmail, creds.superPw)
      await page.waitFor('location.pathname === "/admin"')
      await page.goto(`${BASE}/admin/pendaftaran/${regId}`)
      const link = await page.waitFor(
        `[...document.querySelectorAll('a')].some((a) => a.textContent.trim() === 'Lihat bukti' && a.getAttribute('href') === ${JSON.stringify(`/admin/berkas/${upId}`)} && a.target === '_blank' && /noopener/.test(a.rel))`,
        15_000,
      )
      await page.goto(`${BASE}/admin/berkas/${upId}`)
      const ctype = await page.eval('document.contentType').catch(() => '')
      const why = ctype === 'image/png' ? '' : `; isi=${String(await page.eval('document.body ? document.body.innerText.slice(0, 120) : ""').catch(() => '')).replace(/\s+/g, ' ')}`
      record(S, K[2], link && ctype === 'image/png', `tautan=${link}; contentType=${ctype}${why}`)

      // k3: header + isi + audit.
      const loginRes = await http('POST', '/api/admin/login', { headers: { origin: BASE }, body: { email: creds.superEmail, password: creds.superPw } })
      const superCookie = cookieFrom(loginRes.headers.getSetCookie?.() ?? [])
      const getFile = (id, cookie, q = '') => fetch(`${BASE}/admin/berkas/${id}${q}`, { headers: { cookie, 'x-forwarded-for': nextIp() }, redirect: 'manual' })
      {
        const res = await getFile(upId, superCookie)
        const buf = Buffer.from(await res.arrayBuffer())
        const h = (k) => res.headers.get(k) || ''
        const okHead =
          res.status === 200 &&
          h('content-type') === 'image/png' &&
          h('x-content-type-options') === 'nosniff' &&
          h('content-security-policy') === "sandbox; default-src 'none'" &&
          /no-store/.test(h('cache-control')) &&
          /^inline; filename="bukti-bayar-\d+-[0-9a-f]{8}\.png"$/.test(h('content-disposition')) &&
          !h('set-cookie')
        const dl = await getFile(upId, superCookie, '?unduh=1')
        await dl.arrayBuffer()
        const okDl = dl.status === 200 && /^attachment; filename="bukti-bayar-/.test(dl.headers.get('content-disposition') || '')
        const [aud] = await conn.query("SELECT aksi, detail FROM audit_log WHERE entitas = 'uploads' AND entitas_id = ? ORDER BY id", [upId])
        const views = aud.filter((a) => a.aksi === 'upload.view').length
        const dls = aud.filter((a) => a.aksi === 'upload.download').length
        const clean = aud.every((a) => !/@|rahasia/.test(a.detail || ''))
        record(S, K[3], okHead && buf.equals(png) && okDl && views >= 2 && dls === 1 && clean, `status ${res.status}; csp "${h('content-security-policy')}"; cd "${h('content-disposition')}"; audit view=${views} unduh=${dls}`)
      }

      // k4: akses tanpa sesi / sesi palsu / peran / id lain.
      {
        const none = await getFile(upId, '')
        await none.arrayBuffer()
        const fakeName = cookieFrom(loginRes.headers.getSetCookie?.() ?? []).split('=')[0] || 'inapr_admin'
        const fake = await getFile(upId, `${fakeName}=${'A'.repeat(43)}`)
        await fake.arrayBuffer()
        const pl = await http('POST', '/api/admin/login', { headers: { origin: BASE }, body: { email: creds.pengurusEmail, password: creds.pengurusPw } })
        const peng = await getFile(upId, cookieFrom(pl.headers.getSetCookie?.() ?? []))
        await peng.arrayBuffer()
        const rnd = await getFile('0'.repeat(32), superCookie)
        await rnd.arrayBuffer()
        const tmp = fx.fileForm(fx.makePng())
        const upTemp = await fetch(`${BASE}/api/public/uploads`, { method: 'POST', headers: { origin: ORIGIN, 'content-type': tmp.contentType, 'x-forwarded-for': nextIp() }, body: tmp.body })
        const tempId = (await upTemp.json().catch(() => ({})))?.id ?? ''
        const tmpRes = await getFile(tempId || 'f'.repeat(32), superCookie)
        await tmpRes.arrayBuffer()
        const loc = none.headers.get('location') || ''
        record(
          S,
          K[4],
          none.status === 307 && /\/admin\/login$/.test(new URL(loc, BASE).pathname) && fake.status === 401 && peng.status === 200 && rnd.status === 404 && upTemp.status === 200 && tmpRes.status === 404,
          `tanpa ${none.status}; palsu ${fake.status}; pengurus ${peng.status}; acak ${rnd.status}; temp ${tmpRes.status}`,
        )
      }

      // k5: setujui.
      {
        await page.goto(`${BASE}/admin/pendaftaran/${regId}`)
        await page.waitFor('[...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "Setujui")')
        await page.clickButton('Setujui')
        await page.waitFor('[...document.querySelectorAll("button")].some((b) => b.textContent.trim().startsWith("Ya, setujui"))')
        await page.clickButton('Ya, setujui dan terbitkan Member ID')
        const ok = await page.waitFor('/Member ID terbit: \\S+/.test(document.body.innerText)')
        const [m] = await conn.query("SELECT COUNT(*) AS n FROM members WHERE email = ? AND status = 'Active' AND member_id IS NOT NULL", [email])
        record(S, K[5], ok && Number(m[0]?.n) === 1)
      }

      // k6: berkas palsu -> 415 -> kirim tanpa berkas.
      {
        const nama2 = `Pengunggah Palsu ${tag}`
        const email2 = `unggah-palsu-${tag}@e2e-test.example`
        await openForm(nama2, email2)
        await setFile(fakePath)
        await page.clickButton('Kirim pendaftaran')
        const box = await page.waitFor('/Berkas bukti bayar belum terunggah/.test(document.body.innerText) && /tidak didukung/.test(document.body.innerText)', 15_000)
        const p1 = posts()
        const u415 = p1.find((q) => pathOf(q) === '/api/public/uploads')?.status
        const noReg = !p1.some((q) => pathOf(q) === '/api/public/registrations')
        await page.clickButton('Kirim pendaftaran tanpa berkas')
        const success2 = await page.waitFor('/Pendaftaran diterima/.test(document.body.innerText)', 15_000)
        const [r2] = await conn.query(
          `SELECT r.id, (SELECT COUNT(*) FROM uploads u WHERE u.registration_id = r.id) AS n FROM registrations r
             JOIN members m ON m.id = r.anggota_id WHERE m.email = ? AND r.status = 'Pending'`,
          [email2],
        )
        record(S, K[6], box && u415 === 415 && noReg && success2 && r2.length === 1 && Number(r2[0].n) === 0, `upload ${u415}; daftar sebelum pilihan=${!noReg}; sukses=${success2}`)
      }

      // k7: uploads:purge.
      {
        await conn.query('UPDATE uploads SET created_at = UTC_TIMESTAMP() - INTERVAL 25 HOUR WHERE status = ?', ['temp'])
        const [tempRows] = await conn.query("SELECT path FROM uploads WHERE status = 'temp'")
        const orphanRel = `ab/${'ab'.repeat(16)}.png`
        const orphanAbs = path.join(uploadDir, 'ab', `${'ab'.repeat(16)}.png`)
        await import('node:fs/promises').then((f) => f.mkdir(path.dirname(orphanAbs), { recursive: true }))
        await writeFile(orphanAbs, fx.makePng())
        const old = new Date(Date.now() - 3 * 3600_000)
        await utimes(orphanAbs, old, old)
        const out = await runNode(['--conditions=react-server', '--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', 'scripts/uploads-purge.mjs'], {
          ...process.env,
          DB_NAME: TEST_DB,
          UPLOAD_DIR: uploadDir,
        })
        const [left] = await conn.query("SELECT COUNT(*) AS n FROM uploads WHERE status = 'temp'")
        const tempGone = tempRows.every((r) => !existsSync(path.join(uploadDir, ...r.path.split('/'))))
        const linkedKept = row ? existsSync(path.join(uploadDir, ...row.path.split('/'))) : false
        const m = /temp_dihapus=(\d+).*yatim_dihapus=(\d+)/.exec(out.stdout)
        record(
          S,
          K[7],
          out.status === 0 && Number(left[0].n) === 0 && tempGone && !existsSync(orphanAbs) && linkedKept && !!m && Number(m[1]) >= 1 && Number(m[2]) >= 1 && !/rahasia|@/.test(out.stdout + out.stderr),
          `exit ${out.status}; ${out.stdout.trim().split('\n').pop() ?? ''}; ${orphanRel}`,
        )
      }

      // k8: log.
      {
        await sleep(300)
        const log = server?.logText?.() ?? ''
        const leaks = [/rahasia/.test(log) ? 'nama berkas' : '', /[A-Za-z0-9._%+-]+@e2e-test\.example/.test(log) ? 'email' : '', log.includes(uploadDir) ? 'UPLOAD_DIR' : ''].filter(Boolean)
        record(S, K[8], leaks.length === 0 && /\[api\] uploads tolak:/.test(log), leaks.join(',') || 'bersih')
      }
    }
  }
}

// ---------- main ----------
let browser = null
// Pengaman total: bila macet, cetak hasil sejauh ini, hentikan server/browser, keluar dengan kode 2.
const watchdog = setTimeout(() => {
  record('harness', `selesai dalam ${Math.round(TOTAL_TIMEOUT_MS / 60_000)} mnt`, false, 'BATAS WAKTU TOTAL; proses dihentikan')
  killTree(server)
  browser?.kill?.()
  printSummary()
  process.exit(2)
}, TOTAL_TIMEOUT_MS)
watchdog.unref()
try {
  progress(`mulai (batas total ${Math.round(TOTAL_TIMEOUT_MS / 60_000)} mnt, DB uji ${TEST_DB})`)
  await prepareDb()
  try {
    uploadDir = await mkdtemp(path.join(os.tmpdir(), 'inapr-e2e-upl-'))
    fixturesDir = await mkdtemp(path.join(os.tmpdir(), 'inapr-e2e-fx-'))
  } catch {
    uploadDir = ''
    fixturesDir = ''
  }
  try {
    smtp = await startFakeSmtp()
    smtpPort = smtp.port
    progress(`SMTP tiruan di 127.0.0.1:${smtpPort}`)
  } catch {
    smtp = null
  }
  if (await buildAndStart()) {
    progress('(a) rute situs')
    await siteRoutes()
    const browserPath = findBrowser()
    browser = browserPath ? await launch(browserPath) : null
    progress('(b) landing + API publik')
    await landingApi(browser?.page ?? null)
    progress('(c)-(f) alur DB')
    await dbFlows(browser?.page ?? null)
    const log = server?.logText?.() ?? ''
    // Log server tidak boleh memuat data pribadi uji.
    record('log server', 'log server tanpa email/password uji', !/@e2e-test\.example|Uji-[A-Za-z0-9_-]{16}/.test(log))
  } else {
    for (const s of ['(a) rute situs', '(b) landing + API publik']) skip(s, 'semua langkah', 'TIDAK DIJALANKAN: server tidak siap')
  }
} catch (err) {
  record('harness', 'e2e berjalan tanpa galat tak terduga', false, err?.code || err?.message || err?.name || 'galat')
} finally {
  progress('membersihkan (browser, server, SMTP tiruan, DB uji)')
  if (smtp) await smtp.close().catch(() => {})
  for (const d of [uploadDir, fixturesDir]) if (d) await rm(d, { recursive: true, force: true }).catch(() => {})
  if (browser) await Promise.race([browser.close().catch(() => {}), sleep(10_000)])
  if (server) {
    killTree(server)
    await sleep(500)
  }
  if (conn) {
    if (process.env.E2E_KEEP_DB !== '1') await conn.query(`DROP DATABASE IF EXISTS \`${TEST_DB}\``).catch(() => {})
    await conn.end().catch(() => conn.destroy())
  }
}

function printSummary() {
  let pass = 0
  let fail = 0
  let skipped = 0
  let lastSection = ''
  for (const r of results) {
    if (r.status === 'PASS') pass++
    else if (r.status === 'FAIL') fail++
    else skipped++
    if (r.section !== lastSection) {
      console.log(`\n== ${r.section}`)
      lastSection = r.section
    }
    console.log(`${label(r.status)}  ${r.name}${r.note ? `  (${r.note})` : ''}`)
  }
  console.log(`\nE2E: LULUS ${pass}, GAGAL ${fail}, TIDAK DIJALANKAN ${skipped}`)
  return fail
}

clearTimeout(watchdog)
const failed = printSummary()
process.exitCode = failed > 0 ? 1 : 0
// Bila masih ada handle terbuka (soket/proses anak), jangan menggantung: keluar paksa setelah 3 dtk.
setTimeout(() => process.exit(process.exitCode ?? 0), 3000).unref()

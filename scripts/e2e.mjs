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
 *   (f) logout mencabut sesi (cookie lama 401, baris sesi terhapus); peran pengurus ditolak dari halaman superadmin.
 * Tanpa MySQL: langkah DB ditandai TIDAK DIJALANKAN (bukan lulus); (a) dan sebagian (b) tetap dijalankan.
 * Server yang dijalankan skrip ini selalu dihentikan di akhir.
 */
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync } from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { hashPassword } from '../lib/auth/password.ts'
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
const record = (section, name, ok, note = '') => results.push({ section, name, status: ok ? 'PASS' : 'FAIL', note })
const skip = (section, name, note) => results.push({ section, name, status: 'SKIP', note })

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
const dbSkip = await dbSkipReason()
const DB_NOTE = dbSkip ? `TIDAK DIJALANKAN: ${dbSkip}` : ''
let conn = null
const creds = { superEmail: '', superPw: '', pengurusEmail: '', pengurusPw: '' }

async function prepareDb() {
  const S = '0. DB uji'
  if (dbSkip) {
    for (const n of ['kosongkan DB uji', 'db:migrate', 'db:seed:dev', 'buat admin uji (superadmin + pengurus)']) skip(S, n, DB_NOTE)
    return
  }
  const root = await connect(dbConfigFromEnv({ database: '' }))
  await root.query(`DROP DATABASE IF EXISTS \`${TEST_DB}\``)
  await root.query(`CREATE DATABASE \`${TEST_DB}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`)
  await root.end()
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
    const r = spawnSync('npm run build', { cwd: ROOT, shell: true, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
    record(S, 'npm run build', r.status === 0, `${Math.round((Date.now() - t0) / 1000)} dtk`)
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
  const env = { ...process.env, PORT: String(PORT), APP_ORIGIN: BASE }
  if (!dbSkip) env.DB_NAME = TEST_DB
  const nextBin = path.join(ROOT, 'node_modules', 'next', 'dist', 'bin', 'next')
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
  f: [
    'pengurus ditolak dari halaman superadmin (/admin/akun, /admin/pengaturan-nomor, /admin/audit-log)',
    'login API -> /api/admin/me 200 -> logout 200 -> cookie lama 401, baris sesi terhapus',
    'tombol Keluar di browser -> /admin/login; /admin kembali meminta login',
  ],
}
const SECTION = { c: '(c) daftar anggota -> setujui', d: '(d) kegiatan -> peserta', e: '(e) berita Draft vs Terbit', f: '(f) peran, logout, sesi' }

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
    await page.goto(`${BASE}/anggota`)
    record(S, DB_FLOWS.c[4], await page.waitFor(`document.body.innerText.includes(${JSON.stringify(nama)})`, 10_000))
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
    await page.clickButton('Keluar')
    const atLogin = await page.waitFor('location.pathname === "/admin/login"')
    await page.goto(`${BASE}/admin`)
    const again = await page.waitFor('location.pathname === "/admin/login"')
    record(S, DB_FLOWS.f[2], atLogin && again)
  }
}

// ---------- main ----------
let browser = null
try {
  await prepareDb()
  if (await buildAndStart()) {
    await siteRoutes()
    const browserPath = findBrowser()
    browser = browserPath ? await launch(browserPath) : null
    await landingApi(browser?.page ?? null)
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
  if (browser) await browser.close().catch(() => {})
  if (server) {
    server.kill()
    await sleep(500)
  }
  if (conn) {
    if (process.env.E2E_KEEP_DB !== '1') await conn.query(`DROP DATABASE IF EXISTS \`${TEST_DB}\``).catch(() => {})
    await conn.end().catch(() => {})
  }
}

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
  console.log(`${r.status === 'SKIP' ? 'TIDAK DIJALANKAN' : r.status}  ${r.name}${r.note ? `  (${r.note})` : ''}`)
}
console.log(`\nE2E: LULUS ${pass}, GAGAL ${fail}, TIDAK DIJALANKAN ${skipped}`)
process.exitCode = fail > 0 ? 1 : 0

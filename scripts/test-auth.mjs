#!/usr/bin/env node
/**
 * Tes autentikasi admin (R6) terhadap server yang SEDANG BERJALAN.
 *
 *   npm run build && npm start          (terminal 1; atau npm run dev)
 *   npm run test:auth                   (terminal 2; API_BASE default http://localhost:3000)
 *
 * - Tanpa MySQL: tes proteksi rute, CSRF, header, validasi, rate limit, dan flag cookie penghapus tetap jalan;
 *   tes yang butuh DB ditandai "TIDAK DIJALANKAN" (bukan lulus).
 * - Dengan MySQL (DB_* di .env.local, host lokal): membuat admin SEMENTARA di DB (email @r6-test.example,
 *   password acak yang tidak dicetak), menjalankan login sukses/gagal, pesan identik, kunci 5x, sesi kedaluwarsa,
 *   logout, akun nonaktif, lalu menghapus admin itu.
 * - R15 lupa kata sandi: halaman/API tanpa sesi, CSRF, 405, token acak ditolak. Bila server TANPA SMTP: halaman
 *   menyuruh menghubungi superadmin, API 503, dan (dengan DB) tidak ada token yang dibuat. Alur lengkap dengan SMTP
 *   tiruan ada di `npm run e2e` (bagian j) dan `npm run test:db`.
 * - Tidak pernah mencetak password, token, atau isi cookie.
 */
import { createHash, randomBytes } from 'node:crypto'
import mysql from 'mysql2/promise'
import { hashPassword } from '../lib/auth/password.ts'

const BASE = (process.env.API_BASE || 'http://localhost:3000').replace(/\/+$/, '')
const ORIGIN = new URL(BASE).origin
const COOKIE_NAMES = ['__Host-inapr_admin', 'inapr_admin'] // produksi / dev
const FAILED = 'Email atau kata sandi salah, atau akun tidak dapat masuk saat ini.'
const results = []
const record = (name, ok, note = '') => results.push({ name, status: ok ? 'PASS' : 'FAIL', note })
const skip = (name, note) => results.push({ name, status: 'SKIP', note })

const IP_PREFIX = `2001:db8:${randomBytes(2).toString('hex')}:${randomBytes(2).toString('hex')}`
let ipN = 0
const nextIp = () => `${IP_PREFIX}::${(++ipN).toString(16)}`
const randomToken = () => randomBytes(32).toString('base64url')
const cookieHeader = (token) => COOKIE_NAMES.map((n) => `${n}=${token}`).join('; ')

async function req(method, path, { body, headers = {}, ip, cookie, raw = false } = {}) {
  const h = { 'x-forwarded-for': ip || nextIp(), ...headers }
  if (cookie) h.cookie = cookie
  let payload
  if (body !== undefined) {
    payload = raw ? body : JSON.stringify(body)
    if (!Object.keys(h).some((k) => k.toLowerCase() === 'content-type')) h['content-type'] = 'application/json'
  }
  const res = await fetch(`${BASE}${path}`, { method, headers: h, body: payload, redirect: 'manual' })
  const text = method === 'HEAD' ? '' : await res.text()
  let json
  try {
    json = text ? JSON.parse(text) : undefined
  } catch {
    json = undefined
  }
  return { status: res.status, headers: res.headers, text, json, setCookies: res.headers.getSetCookie?.() ?? [] }
}
const same = { origin: ORIGIN }
const post = (path, body, opts = {}) => req('POST', path, { body, ...opts, headers: { ...same, ...(opts.headers || {}) } })

function adminHeadersOk(r) {
  const cc = r.headers.get('cache-control') || ''
  const robots = r.headers.get('x-robots-tag') || ''
  const xfo = r.headers.get('x-frame-options') || ''
  const csp = r.headers.get('content-security-policy') || ''
  return cc.includes('no-store') && robots.includes('noindex') && robots.includes('nofollow') && xfo === 'DENY' && csp.includes("frame-ancestors 'none'")
}
const isJsonErr = (r, status) => r.status === status && (r.headers.get('content-type') || '').startsWith('application/json') && r.json?.ok === false

function sessionCookieFrom(r) {
  for (const sc of r.setCookies) {
    const name = sc.split('=')[0]
    if (COOKIE_NAMES.includes(name)) return { name, raw: sc, value: sc.slice(name.length + 1).split(';')[0] }
  }
  return null
}
function flagsOk(raw, name) {
  const lower = raw.toLowerCase()
  const secureNeeded = name.startsWith('__Host-')
  return (
    lower.includes('httponly') &&
    lower.includes('samesite=strict') &&
    lower.includes('path=/') &&
    !lower.includes('domain=') &&
    (!secureNeeded || lower.includes('secure'))
  )
}

// ---------- tanpa DB ----------

async function noDbSuite() {
  let r = await req('GET', '/admin')
  record('GET /admin tanpa sesi -> redirect /admin/login', [302, 303, 307, 308].includes(r.status) && new URL(r.headers.get('location') || '', BASE).pathname === '/admin/login', `status ${r.status}`)
  record('redirect /admin membawa header admin (no-store, noindex, DENY)', adminHeadersOk(r))
  r = await req('GET', '/admin/anggota/1')
  record('GET /admin/** tanpa sesi -> redirect', [307, 308].includes(r.status))
  r = await req('GET', '/admin', { cookie: cookieHeader('bukan-token') })
  record('GET /admin cookie salah format -> redirect', r.status === 307)

  r = await req('GET', '/admin/login')
  record('GET /admin/login 200 HTML', r.status === 200 && (r.headers.get('content-type') || '').includes('text/html'))
  record('/admin/login header no-store + noindex,nofollow + tidak boleh di-frame', adminHeadersOk(r))
  record(
    '/admin/login form aksesibel (label, autocomplete username/current-password, aria-live)',
    /autoComplete="username"|autocomplete="username"/i.test(r.text) &&
      /autocomplete="current-password"/i.test(r.text) &&
      /<label[^>]+for="login-email"/i.test(r.text) &&
      /aria-live="assertive"/.test(r.text) &&
      !/alert\(/.test(r.text),
  )
  record('/admin/login meta robots noindex', /<meta name="robots" content="noindex, nofollow/.test(r.text))

  for (const path of ['/api/admin/me', '/api/admin/apa-saja', '/api/admin']) {
    r = await req('GET', path)
    record(`GET ${path} tanpa sesi -> 401 JSON`, isJsonErr(r, 401), `status ${r.status}`)
    record(`GET ${path} header admin`, adminHeadersOk(r))
  }
  r = await req('GET', '/api/admin/me', { cookie: cookieHeader('x'.repeat(43) + '!') })
  record('GET /api/admin/me cookie salah format -> 401', isJsonErr(r, 401))
  r = await req('GET', '/api/admin/me', { cookie: cookieHeader(randomToken()) })
  if (r.status === 503) skip('GET /api/admin/me token acak -> 401', 'TIDAK DIJALANKAN: DB tidak tersedia (503)')
  else record('GET /api/admin/me token acak -> 401', isJsonErr(r, 401), `status ${r.status}`)

  // CSRF
  const login = { email: 'csrf@r6-test.example', password: 'Kuda-Laut-Berenang-47' }
  r = await req('POST', '/api/admin/login', { body: login, headers: { origin: 'https://jahat.example' } })
  record('POST login Origin asing -> 403', isJsonErr(r, 403))
  r = await req('POST', '/api/admin/login', { body: login })
  record('POST login tanpa Origin/Sec-Fetch-Site -> 403', isJsonErr(r, 403))
  r = await req('POST', '/api/admin/login', { body: login, headers: { origin: ORIGIN, 'sec-fetch-site': 'cross-site' } })
  record('POST login Sec-Fetch-Site cross-site -> 403', isJsonErr(r, 403))
  r = await req('POST', '/api/admin/logout', { cookie: cookieHeader(randomToken()), headers: { origin: 'https://jahat.example' } })
  record('POST logout Origin asing -> 403', isJsonErr(r, 403) && r.setCookies.length === 0)
  r = await req('POST', '/admin', { body: {}, cookie: cookieHeader(randomToken()), headers: { origin: 'https://jahat.example' } })
  record('POST /admin (aksi server) Origin asing -> 403', r.status === 403)
  r = await req('DELETE', '/api/admin/anggota/1', { cookie: cookieHeader(randomToken()), headers: { origin: 'null' } })
  record('DELETE /api/admin/* Origin null -> 403', isJsonErr(r, 403))
  record('403 membawa header admin', adminHeadersOk(r))

  // R15: lupa kata sandi (tanpa sesi)
  r = await req('GET', '/admin/lupa-sandi')
  const resetMode = /Hubungi superadmin/.test(r.text) ? 'tanpa-smtp' : /id="forgot-email"/.test(r.text) ? 'smtp' : '?'
  record('GET /admin/lupa-sandi tanpa sesi 200 + header admin (formulir atau "hubungi superadmin")', r.status === 200 && adminHeadersOk(r) && resetMode !== '?', `status ${r.status}; mode ${resetMode}`)
  r = await req('GET', `/admin/atur-ulang/${randomToken()}`)
  record('GET /admin/atur-ulang/<token acak> tanpa sesi 200, tanpa formulir', r.status === 200 && adminHeadersOk(r) && !/id="reset-baru"/.test(r.text) && /tidak valid|tidak tersedia/.test(r.text), `status ${r.status}`)
  r = await req('POST', '/api/admin/lupa-sandi', { body: { email: 'a@b.test' }, headers: { origin: 'https://jahat.example' } })
  record('POST lupa-sandi Origin asing -> 403', isJsonErr(r, 403))
  r = await req('POST', '/api/admin/atur-ulang', { body: { token: randomToken(), baru: 'x', konfirmasi: 'x' }, headers: { origin: 'https://jahat.example' } })
  record('POST atur-ulang Origin asing -> 403', isJsonErr(r, 403))
  r = await req('GET', '/api/admin/lupa-sandi')
  const r405 = await req('GET', '/api/admin/atur-ulang')
  record('GET lupa-sandi/atur-ulang API -> 405', isJsonErr(r, 405) && isJsonErr(r405, 405))
  r = await post('/api/admin/atur-ulang', { token: randomToken(), baru: 'Kuda-Laut-Berenang-47', konfirmasi: 'Kuda-Laut-Berenang-47' })
  if (r.status === 503) skip('POST atur-ulang token acak -> 400 invalid_token', 'TIDAK DIJALANKAN: DB tidak tersedia (503)')
  else record('POST atur-ulang token acak -> 400 invalid_token (pesan generik)', isJsonErr(r, 400) && r.json?.code === 'invalid_token', `status ${r.status}`)
  if (resetMode === 'tanpa-smtp') {
    r = await post('/api/admin/lupa-sandi', { email: 'siapa-saja@r6-test.example' })
    record('tanpa SMTP: POST lupa-sandi -> 503 "hubungi superadmin"', isJsonErr(r, 503) && /Hubungi superadmin/.test(r.json?.error ?? ''), `status ${r.status}`)
  }
  globalThis.__resetMode = resetMode

  // validasi
  r = await post('/api/admin/login', 'email=a', { raw: true, headers: { 'content-type': 'application/x-www-form-urlencoded' } })
  record('POST login Content-Type salah -> 415', isJsonErr(r, 415))
  r = await post('/api/admin/login', '{rusak', { raw: true })
  record('POST login JSON rusak -> 400', isJsonErr(r, 400))
  r = await post('/api/admin/login', { email: 'a@b.test' })
  record('POST login tanpa password -> 400', isJsonErr(r, 400))
  r = await post('/api/admin/login', { email: 'x'.repeat(5000), password: 'y' })
  record('POST login badan > 2 KB -> 413', isJsonErr(r, 413))
  r = await req('GET', '/api/admin/login')
  record('GET /api/admin/login -> 405 + Allow', isJsonErr(r, 405) && r.headers.get('allow') === 'POST')
  r = await req('GET', '/api/admin/logout', { cookie: cookieHeader(randomToken()) })
  record('GET /api/admin/logout -> 405', isJsonErr(r, 405))

  // logout: cookie selalu dihapus dengan flag lengkap
  r = await post('/api/admin/logout', undefined, { cookie: cookieHeader(randomToken()) })
  const cleared = sessionCookieFrom(r)
  record('POST logout menghapus cookie (Max-Age=0) dengan HttpOnly/SameSite=Strict/Path=/(+Secure di produksi)', !!cleared && cleared.value === '' && /max-age=0/i.test(cleared.raw) && flagsOk(cleared.raw, cleared.name), `status ${r.status}`)
  record('POST logout status 200 (DB) atau 503 (tanpa DB)', r.status === 200 || r.status === 503)

  // rate limit per IP (20 / 15 menit) dan per email (10 / 15 menit)
  const ip = nextIp()
  let last
  for (let i = 0; i < 21; i++) last = await post('/api/admin/login', { email: `rl${i}@r6-test.example`, password: 'Salah-Sandi-1234' }, { ip })
  record('rate limit IP login: percobaan ke-21 -> 429 + Retry-After', isJsonErr(last, 429) && Number(last.headers.get('retry-after')) > 0, `status ${last.status}`)
  const email = `rl-email-${randomBytes(3).toString('hex')}@r6-test.example`
  for (let i = 0; i < 11; i++) last = await post('/api/admin/login', { email, password: 'Salah-Sandi-1234' })
  record('rate limit email login: percobaan ke-11 (IP berbeda) -> 429', isJsonErr(last, 429), `status ${last.status}`)
}

// ---------- dengan DB ----------

async function dbSuite() {
  const probe = await post('/api/admin/login', { email: `probe-${randomBytes(3).toString('hex')}@r6-test.example`, password: 'Salah-Sandi-1234' })
  const DB_CASES = [
    'login sukses + cookie berflag benar',
    '/api/admin/me & /admin dengan sesi',
    'pesan galat identik (email tak ada / password salah / terkunci / nonaktif)',
    'kunci akun setelah 5 gagal',
    'sesi kedaluwarsa ditolak',
    'logout mencabut sesi',
    'audit_log tanpa password',
  ]
  if (probe.status === 503) {
    for (const c of DB_CASES) skip(c, 'TIDAK DIJALANKAN: server menjawab 503 (DB tidak tersedia)')
    return
  }
  record('login email tak dikenal -> 401 pesan baku', isJsonErr(probe, 401) && probe.json.error === FAILED)
  const host = process.env.DB_HOST || '127.0.0.1'
  if (!process.env.DB_USER || !process.env.DB_NAME || !['127.0.0.1', 'localhost', '::1'].includes(host)) {
    for (const c of DB_CASES) skip(c, 'TIDAK DIJALANKAN: DB_* lokal tidak diatur untuk membuat admin uji')
    return
  }
  const conn = await mysql.createConnection({
    host,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME,
    timezone: 'Z',
  })
  const email = `admin-${randomBytes(4).toString('hex')}@r6-test.example`
  const password = `Uji-${randomBytes(12).toString('base64url')}`
  const [ins] = await conn.query(
    "INSERT INTO admins (email, nama, kata_sandi_hash, peran, aktif) VALUES (?, 'Admin Uji R6', ?, 'pengurus', 1)",
    [email, await hashPassword(password)],
  )
  const adminId = ins.insertId
  try {
    let r = await post('/api/admin/login', { email, password })
    const c = sessionCookieFrom(r)
    record('login sukses + cookie berflag benar', r.status === 200 && r.json?.admin?.nama === 'Admin Uji R6' && !!c && flagsOk(c.raw, c.name) && /expires=/i.test(c.raw))
    const cookie = c ? `${c.name}=${c.value}` : ''
    const [srows] = await conn.query('SELECT token_hash FROM admin_sessions WHERE admin_id = ?', [adminId])
    const expected = createHash('sha256').update(c?.value || '').digest('hex')
    record('DB menyimpan SHA-256 token, bukan token', srows.length === 1 && srows[0].token_hash === expected && srows[0].token_hash !== c?.value)
    r = await req('GET', '/api/admin/me', { cookie })
    const page = await req('GET', '/admin', { cookie })
    record('/api/admin/me & /admin dengan sesi', r.status === 200 && r.json?.admin?.peran === 'pengurus' && page.status === 200 && page.text.includes('Selamat datang'))

    const wrong = await post('/api/admin/login', { email, password: password + 'x' })
    const unknown = await post('/api/admin/login', { email: `x-${email}`, password })
    for (let i = 0; i < 4; i++) await post('/api/admin/login', { email, password: password + i })
    const [[lockRow]] = await conn.query('SELECT terkunci_sampai FROM admins WHERE id = ?', [adminId])
    const locked = await post('/api/admin/login', { email, password })
    record('kunci akun setelah 5 gagal', !!lockRow.terkunci_sampai && locked.status === 401)
    await conn.query('UPDATE admins SET terkunci_sampai = NULL, gagal_login = 0, aktif = 0 WHERE id = ?', [adminId])
    const inactive = await post('/api/admin/login', { email, password })
    const bodies = [wrong, unknown, locked, inactive].map((x) => `${x.status}|${x.text}`)
    record('pesan galat identik (email tak ada / password salah / terkunci / nonaktif)', new Set(bodies).size === 1 && wrong.json?.error === FAILED)
    await conn.query('UPDATE admins SET aktif = 1 WHERE id = ?', [adminId])

    await conn.query('UPDATE admin_sessions SET kedaluwarsa = UTC_TIMESTAMP() - INTERVAL 1 MINUTE WHERE admin_id = ?', [adminId])
    r = await req('GET', '/api/admin/me', { cookie })
    record('sesi kedaluwarsa ditolak', isJsonErr(r, 401))

    r = await post('/api/admin/login', { email, password })
    const c2 = sessionCookieFrom(r)
    const cookie2 = c2 ? `${c2.name}=${c2.value}` : ''
    r = await post('/api/admin/logout', undefined, { cookie: cookie2 })
    const after = await req('GET', '/api/admin/me', { cookie: cookie2 })
    record('logout mencabut sesi', r.status === 200 && isJsonErr(after, 401))

    if (globalThis.__resetMode === 'tanpa-smtp') {
      r = await post('/api/admin/lupa-sandi', { email })
      const [[tk]] = await conn.query('SELECT COUNT(*) AS n FROM admin_password_resets WHERE admin_id = ?', [adminId])
      record('tanpa SMTP: lupa-sandi untuk admin nyata -> 503, TIDAK ada token dibuat', isJsonErr(r, 503) && Number(tk.n) === 0, `status ${r.status}; token ${tk.n}`)
    } else {
      skip('tanpa SMTP: lupa-sandi untuk admin nyata -> 503, TIDAK ada token dibuat', 'TIDAK DIJALANKAN: server memakai SMTP (alur dengan SMTP diuji di e2e bagian j)')
    }

    const [audits] = await conn.query('SELECT detail FROM audit_log WHERE admin_id = ? OR entitas_id = ?', [adminId, String(adminId)])
    record('audit_log tanpa password', audits.length > 0 && !JSON.stringify(audits).includes(password))
  } finally {
    await conn.query('DELETE FROM admins WHERE id = ?', [adminId])
    await conn.end()
  }
}

try {
  await noDbSuite()
  await dbSuite()
} catch (err) {
  record('tes berjalan tanpa galat tak terduga', false, err?.code || err?.name || 'galat')
}

let pass = 0
let fail = 0
let skipped = 0
for (const r of results) {
  if (r.status === 'PASS') pass++
  else if (r.status === 'FAIL') fail++
  else skipped++
  console.log(`${r.status === 'SKIP' ? 'TIDAK DIJALANKAN' : r.status}  ${r.name}${r.note ? `  (${r.note})` : ''}`)
}
console.log(`\nLULUS ${pass}, GAGAL ${fail}, TIDAK DIJALANKAN ${skipped}`)
process.exitCode = fail > 0 ? 1 : 0

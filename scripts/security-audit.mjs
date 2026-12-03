#!/usr/bin/env node
/**
 * Audit keamanan HTTP (R9) terhadap server yang SEDANG BERJALAN (`npm run build && npm start`, sebaiknya produksi).
 *
 *   npm run test:security          (API_BASE default http://localhost:3000)
 *
 * Memeriksa sungguhan (mengirim permintaan), tanpa DB: semua halaman /admin dan rute /api/admin tanpa sesi ditolak,
 * cookie palsu tidak membuka data, CSRF (Origin asing, Origin null, prefiks host, Sec-Fetch-Site), injeksi SQL di
 * path/query/badan tidak memicu 500 atau membocorkan detail, XSS terpantul, header injection (CRLF), open redirect,
 * Host header, berkas sensitif/traversal, source map, ukuran badan, header keamanan per kelas rute, metode TRACE.
 * Kasus yang butuh DB (IDOR dengan data, XSS tersimpan, lockout, pengurus vs superadmin) ada di test:admin,
 * test:auth, test:api, dan e2e; tanpa MySQL kasus itu TIDAK DIJALANKAN di sana.
 * Tidak mencetak cookie/token. Hasil: PASS / FAIL per kasus.
 */
import { randomBytes } from 'node:crypto'
import { readdirSync, statSync } from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const BASE = (process.env.API_BASE || 'http://localhost:3000').replace(/\/+$/, '')
const ORIGIN = new URL(BASE).origin
const EVIL = 'https://evil.example'
const results = []
const record = (group, name, ok, note = '') => results.push({ group, name, status: ok ? 'PASS' : 'FAIL', note })

let ipN = 0
const IP_PREFIX = `2001:db8:5ec:${randomBytes(2).toString('hex')}`
const nextIp = () => `${IP_PREFIX}::${(++ipN).toString(16)}`

async function req(method, p, { body, headers = {}, cookie, raw = false } = {}) {
  const h = { 'x-forwarded-for': nextIp(), ...headers }
  if (cookie) h.cookie = cookie
  let payload
  if (body !== undefined) {
    payload = raw ? body : JSON.stringify(body)
    if (!Object.keys(h).some((k) => k.toLowerCase() === 'content-type')) h['content-type'] = 'application/json'
  }
  const res = await fetch(`${BASE}${p}`, { method, headers: h, body: payload, redirect: 'manual' })
  const text = method === 'HEAD' ? '' : await res.text()
  let json
  try {
    json = text ? JSON.parse(text) : undefined
  } catch {
    json = undefined
  }
  return { status: res.status, headers: res.headers, text, json, setCookies: res.headers.getSetCookie?.() ?? [] }
}

/** Permintaan mentah (node:http) untuk header yang dilarang fetch (Host) dan path yang tidak dinormalisasi. */
function rawReq(method, rawPath, headers = {}) {
  const u = new URL(BASE)
  return new Promise((resolve) => {
    const r = http.request(
      { host: u.hostname, port: u.port || 80, method, path: rawPath, headers: { 'x-forwarded-for': nextIp(), ...headers } },
      (res) => {
        let data = ''
        res.setEncoding('utf8')
        res.on('data', (d) => (data += d.length + data.length > 200_000 ? '' : d))
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, text: data }))
      },
    )
    r.on('error', (e) => resolve({ status: 0, headers: {}, text: '', error: e.code }))
    r.setTimeout(15_000, () => r.destroy())
    r.end()
  })
}

const COOKIE_NAMES = ['__Host-inapr_admin', 'inapr_admin']
const forgedCookie = () => COOKIE_NAMES.map((n) => `${n}=${randomBytes(32).toString('base64url')}`).join('; ')
const LEAK_RE = /\bER_[A-Z_]+|sqlMessage|sqlState|You have an error in your SQL|mysql2|ECONNREFUSED|at [\w.<>]+ \([^)]*:\d+:\d+\)|node:internal|\/lib\/[a-z_-]+\.ts|C:\\\\|webpack-internal/
const leaks = (t) => LEAK_RE.test(t)
const redirectsTo = (r, p) => [301, 302, 303, 307, 308].includes(r.status) && new URL(r.headers.get('location') || '/', BASE).pathname === p

// ---------- daftar rute admin dari berkas ----------
function walkPages(dir, base = '/admin') {
  const out = []
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name)
    if (statSync(full).isDirectory()) {
      if (name.startsWith('_')) continue
      const seg = name.startsWith('(') ? '' : name.startsWith('[') ? '1' : name
      out.push(...walkPages(full, seg ? `${base}/${seg}` : base))
    } else if (name === 'page.tsx') {
      out.push(base)
    }
  }
  return out
}
function walkApi(dir, base = '/api/admin') {
  const out = []
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name)
    if (statSync(full).isDirectory()) {
      const seg = name.startsWith('[[') ? 'apa-saja' : name.startsWith('[') ? '1' : name
      out.push(...walkApi(full, `${base}/${seg}`))
    } else if (name === 'route.ts') out.push(base)
  }
  return out
}
const ADMIN_PAGES = walkPages(path.join(ROOT, 'app', 'admin')).filter((p) => p !== '/admin/login')
const ADMIN_API = walkApi(path.join(ROOT, 'app', 'api', 'admin'))

// ---------- A. autentikasi & otorisasi ----------
async function authChecks() {
  const G = 'A. auth/otorisasi'
  const bad = []
  for (const p of ADMIN_PAGES) {
    const r = await req('GET', p)
    if (!redirectsTo(r, '/admin/login') || (r.headers.get('cache-control') || '') !== 'no-store') bad.push(`${p}:${r.status}`)
  }
  record(G, `${ADMIN_PAGES.length} halaman /admin tanpa sesi -> 307 /admin/login + no-store`, bad.length === 0, bad.join(' '))

  const forged = forgedCookie()
  const bad2 = []
  for (const p of ADMIN_PAGES) {
    const r = await req('GET', p, { cookie: forged })
    const ok = redirectsTo(r, '/admin/login') || (!/<table/i.test(r.text) && !/Keluar<\/button>/.test(r.text) && !leaks(r.text))
    if (!ok) bad2.push(`${p}:${r.status}`)
  }
  record(G, `${ADMIN_PAGES.length} halaman /admin dengan cookie palsu -> tanpa data/panel/detail teknis`, bad2.length === 0, bad2.join(' '))

  const bad3 = []
  for (const p of ADMIN_API.filter((x) => !x.endsWith('/login'))) {
    for (const method of ['GET', 'POST', 'PUT', 'DELETE']) {
      const headers = method === 'GET' ? {} : { origin: ORIGIN }
      const r = await req(method, p, { headers, body: method === 'GET' ? undefined : {} })
      if (r.status === 200 || r.status >= 500 || leaks(r.text)) bad3.push(`${method} ${p}:${r.status}`)
      if (method === 'GET' && !p.endsWith('/logout') && r.status !== 401) bad3.push(`GET ${p}:${r.status}≠401`)
    }
  }
  record(G, `${ADMIN_API.length - 1} rute /api/admin tanpa sesi (GET/POST/PUT/DELETE) -> 401/403/405, tidak 200/5xx`, bad3.length === 0, bad3.join(' '))

  const me = await req('GET', '/api/admin/me', { cookie: forged })
  record(G, 'GET /api/admin/me dengan token acak berformat benar -> bukan 200 (401, atau 503 tanpa DB)', [401, 503].includes(me.status), String(me.status))

  // Server action panel tanpa sesi (same-origin) -> dialihkan ke login, bukan dijalankan.
  const sa = await req('POST', '/admin/anggota', { headers: { origin: ORIGIN, 'next-action': 'a'.repeat(42), 'content-type': 'text/plain;charset=UTF-8' }, body: '[]', raw: true })
  record(G, 'server action POST /admin/anggota tanpa sesi -> tidak dijalankan (307 login / 4xx)', redirectsTo(sa, '/admin/login') || (sa.status >= 400 && sa.status < 500), String(sa.status))

  // Cookie flags dari logout (cookie penghapus memakai flag yang sama dengan cookie sesi).
  const lo = await req('POST', '/api/admin/logout', { headers: { origin: ORIGIN }, cookie: forged })
  const sc = lo.setCookies.find((c) => /inapr_admin=/.test(c)) || ''
  const prod = /__Host-/.test(sc)
  const flagsOk = /HttpOnly/i.test(sc) && /SameSite=Strict/i.test(sc) && /Path=\//.test(sc) && !/Domain=/i.test(sc) && (!prod || /Secure/i.test(sc))
  record(G, `cookie sesi: HttpOnly; SameSite=Strict; Path=/; tanpa Domain${prod ? '; Secure; awalan __Host-' : ' (mode dev: tanpa __Host-)'}`, flagsOk, prod ? 'produksi' : 'dev')

  // 404 vs 401: rute admin yang ada dan tidak ada dijawab sama tanpa sesi (tidak membocorkan keberadaan).
  const a = await req('GET', '/api/admin/members/export')
  const b = await req('GET', '/api/admin/rahasia-tidak-ada')
  record(G, '/api/admin rute ada vs tidak ada tanpa sesi -> jawaban identik (401)', a.status === 401 && b.status === 401 && a.text === b.text)
  const c = await req('GET', '/api/public/activities/999999999')
  const d = await req('GET', '/api/public/activities/abc')
  record(G, 'API publik: id tidak ada / tidak terbit / bukan angka -> 404 seragam (503 tanpa DB)', (c.status === 404 && d.status === 404 && c.text === d.text) || c.status === 503, `${c.status}/${d.status}`)
}

// ---------- B. CSRF ----------
async function csrfChecks() {
  const G = 'B. CSRF'
  const targets = [
    ['/api/admin/login', { email: 'x@contoh.example', password: 'x' }],
    ['/api/admin/logout', {}],
    ['/api/public/registrations', { nama: 'Uji', email: 'uji@contoh.example', institusi: 'Uji', tahun_daftar: 2026, persetujuan_privasi: true }],
    ['/api/public/activities/1/register', { nama: 'Uji', email: 'uji@contoh.example', persetujuan_privasi: true }],
    ['/admin/anggota', {}],
  ]
  const host = new URL(BASE).host
  const variants = [
    ['Origin asing', { origin: EVIL }],
    ['Origin null', { origin: 'null' }],
    ['tanpa Origin & tanpa Sec-Fetch-Site', {}],
    ['Origin prefiks host (localhost:port.evil.example)', { origin: `http://${host}.evil.example` }],
    ['Origin asing + Sec-Fetch-Site cross-site', { origin: EVIL, 'sec-fetch-site': 'cross-site' }],
    ['Sec-Fetch-Site same-site (subdomain)', { 'sec-fetch-site': 'same-site', origin: `http://sub.${host}` }],
  ]
  for (const [label, headers] of variants) {
    const bad = []
    for (const [p, body] of targets) {
      const r = await req('POST', p, { headers, body })
      if (r.status !== 403) bad.push(`${p}:${r.status}`)
    }
    record(G, `POST mutasi (${targets.length} rute) dengan ${label} -> 403`, bad.length === 0, bad.join(' '))
  }
  // Form lintas situs klasik (text/plain / urlencoded) ke API publik.
  const f = await req('POST', '/api/public/registrations', { headers: { origin: EVIL, 'content-type': 'application/x-www-form-urlencoded' }, body: 'nama=x', raw: true })
  record(G, 'form urlencoded lintas situs ke API publik -> 403', f.status === 403, String(f.status))
  const o = await req('OPTIONS', '/api/public/registrations', { headers: { origin: EVIL, 'access-control-request-method': 'POST' } })
  record(G, 'preflight CORS lintas situs -> tanpa Access-Control-Allow-Origin', !o.headers.get('access-control-allow-origin'), String(o.status))
}

// ---------- C. injeksi ----------
const SQLI = ["1' OR '1'='1", '1 OR 1=1', "1;DROP TABLE members--", "' UNION SELECT email,kata_sandi_hash FROM admins--", '1%27%20OR%20SLEEP(3)--', '%00', '../../etc/passwd']
async function injectionChecks() {
  const G = 'C. injeksi'
  const bad = []
  const slow = []
  for (const s of SQLI) {
    const enc = s.includes('%') ? s : encodeURIComponent(s)
    for (const p of [`/api/public/activities/${enc}`, `/api/public/news/${enc}`, `/api/public/activities/${enc}/register`]) {
      const t0 = Date.now()
      const r = await req(p.endsWith('/register') ? 'POST' : 'GET', p, p.endsWith('/register') ? { headers: { origin: ORIGIN }, body: {} } : {})
      if (Date.now() - t0 > 2500) slow.push(p)
      if (r.status !== 404 || leaks(r.text)) bad.push(`${p}:${r.status}`)
    }
    for (const p of ['/api/public/members', '/api/public/activities', '/api/public/news', '/admin/login']) {
      const r = await req('GET', `${p}?q=${enc}&jenis=${enc}&page=${enc}&id=${enc}`)
      if (r.status >= 500 && r.status !== 503) bad.push(`${p}?q:${r.status}`)
      if (leaks(r.text)) bad.push(`${p}?q:bocor`)
    }
  }
  record(G, `SQLi di path id/slug (${SQLI.length} muatan × 3 rute) -> 404 sebelum query; query string diabaikan; tanpa 500/bocoran`, bad.length === 0, bad.slice(0, 6).join(' '))
  record(G, 'muatan SLEEP() tidak menunda respons (> 2,5 dtk)', slow.length === 0, slow.join(' '))

  const bodyBad = []
  for (const s of SQLI) {
    const r = await req('POST', '/api/public/registrations', {
      headers: { origin: ORIGIN },
      body: { nama: s, email: `${encodeURIComponent(s).slice(0, 20)}@contoh.example`, institusi: s, tahun_daftar: 2026, persetujuan_privasi: true },
    })
    if (![200, 400, 429, 503].includes(r.status) || leaks(r.text)) bodyBad.push(r.status)
  }
  record(G, 'SQLi di badan POST -> 200/400/429/503 (tanpa 500/bocoran; disimpan sebagai teks oleh query terparameter)', bodyBad.length === 0, bodyBad.join(','))

  const x = await req('GET', `/api/public/news/${encodeURIComponent('<script>alert(1)</script>')}`)
  record(G, 'XSS terpantul di API: slug berisi <script> -> 404 JSON (bukan HTML, tanpa gema)', x.status === 404 && /^application\/json/.test(x.headers.get('content-type') || '') && !x.text.includes('<script>'))
  const x2 = await rawReq('GET', '/%3Cscript%3Ealert(1)%3C/script%3E')
  record(G, 'XSS terpantul di halaman 404: path berisi <script> tidak digemakan mentah', x2.status === 404 && !x2.text.includes('<script>alert(1)</script>'), String(x2.status))
  const x3 = await req('GET', `/admin/login?error=${encodeURIComponent('<img src=x onerror=alert(1)>')}`)
  record(G, 'XSS terpantul di /admin/login?error=... tidak digemakan', !x3.text.includes('<img src=x onerror=alert(1)>'))

  const crlf = []
  for (const p of ['/index.html?x=%0d%0aSet-Cookie:%20injected=1', '/%0d%0aSet-Cookie:%20injected=1', '/admin/%0d%0aSet-Cookie:%20injected=1', '/api/public/news/%0d%0aSet-Cookie:%20injected=1']) {
    const r = await rawReq('GET', p)
    const sc = [].concat(r.headers['set-cookie'] || []).join(';')
    // Gagal bila ada Set-Cookie hasil sisipan, atau CR/LF mentah lolos ke header Location (nilai ter-encode %0D%0A aman).
    if (/injected/.test(sc) || /[\r\n]/.test(String(r.headers.location || ''))) crlf.push(p)
  }
  record(G, 'header injection (CRLF di path/query) tidak menghasilkan header baru', crlf.length === 0, crlf.join(' '))
}

// ---------- D. open redirect & Host ----------
async function redirectChecks() {
  const G = 'D. open redirect / Host'
  const paths = [
    '//evil.example',
    '//evil.example/%2e%2e',
    '/%2F%2Fevil.example',
    '/\\evil.example',
    '/index.html?next=https://evil.example',
    '/admin/login?next=https://evil.example&redirect=//evil.example&returnTo=https://evil.example',
    '/admin?next=https://evil.example',
    '/memberlist.html/..%2F%2Fevil.example',
  ]
  const bad = []
  for (const p of paths) {
    const r = await rawReq('GET', p)
    const loc = r.headers.location
    if (loc) {
      const u = new URL(loc, BASE)
      if (u.host !== new URL(BASE).host) bad.push(`${p} -> ${loc}`)
    }
  }
  record(G, `${paths.length} pola open redirect -> tidak ada Location ke host asing`, bad.length === 0, bad.join(' | '))
  const h = await rawReq('GET', '/admin', { host: 'evil.example' })
  const loc = String(h.headers.location || '')
  record(
    G,
    'Host: evil.example pada /admin -> Location relatif/host sendiri (bukan evil.example)',
    !/evil\.example/.test(loc),
    `${h.status} ${loc} (catatan: bila gagal, Location dibangun dari header Host; dampak rendah bila proxy menetapkan Host)`,
  )
}

// ---------- E. berkas sensitif & kebocoran ----------
async function exposureChecks() {
  const G = 'E. kebocoran berkas/info'
  const files = [
    '/.env', '/.env.local', '/.env.example', '/.git/config', '/.git/HEAD', '/package.json', '/package-lock.json', '/next.config.ts',
    '/db/schema.sql', '/db/seed.dev.sql', '/scripts/migrate.mjs', '/lib/db.ts', '/tsconfig.json', '/landing/.env.example',
    '/landing/package.json', '/landing/%2e%2e/package.json', '/landing/..%2f..%2fpackage.json', '/_next/..%2fpackage.json',
    '/_next/static/..%2f..%2fpackage.json', '/.next/BUILD_ID', '/_next/server/app/admin.html', '/public/landing/index.html',
    '/AGENTS.md', '/README.md', '/docs/AUDIT-KEAMANAN.md',
  ]
  const bad = []
  for (const f of files) {
    const r = await rawReq('GET', f)
    const sensitive = /"dependencies"|DB_PASSWORD|\[core\]|CREATE TABLE|INSERT IGNORE|ref: refs|"compilerOptions"/.test(r.text)
    if (r.status === 200 && sensitive) bad.push(`${f}:${r.status}`)
    if (r.status === 200 && !sensitive && !/<title>Halaman tidak ditemukan/.test(r.text) && f !== '/public/landing/index.html') bad.push(`${f}:200?`)
  }
  record(G, `${files.length} berkas sensitif/traversal -> tidak tersaji`, bad.length === 0, bad.join(' '))

  const home = await req('GET', '/admin/login')
  const chunk = /\/_next\/static\/[^"']+?\.js/.exec(home.text)?.[0]
  if (chunk) {
    const m = await req('GET', `${chunk}.map`)
    record(G, 'source map JS klien tidak diterbitkan', m.status === 404, `${chunk.split('/').pop()}.map -> ${m.status}`)
    const js = await req('GET', chunk)
    record(G, 'chunk JS klien tanpa sourceMappingURL', !/sourceMappingURL=/.test(js.text))
  } else {
    record(G, 'chunk JS klien ditemukan untuk cek source map', false)
  }

  const errs = []
  for (const [m, p, body, headers] of [
    ['POST', '/api/public/registrations', '{rusak', { origin: ORIGIN }],
    ['POST', '/api/admin/login', '{rusak', { origin: ORIGIN }],
    ['GET', '/api/public/tidak-ada'],
    ['GET', '/api/admin/tidak-ada'],
    ['DELETE', '/api/public/members', undefined, { origin: ORIGIN }],
  ]) {
    const r = await req(m, p, { body, raw: true, headers: { 'content-type': 'application/json', ...(headers || {}) } })
    if (leaks(r.text) || r.text.length > 400 || !/^application\/json/.test(r.headers.get('content-type') || '')) errs.push(`${m} ${p}:${r.status}`)
  }
  record(G, 'pesan galat API: JSON singkat tanpa SQL/stack/path', errs.length === 0, errs.join(' '))

  const pub = await req('GET', '/api/public/members')
  if (pub.status === 200) {
    const keys = new Set((pub.json?.items ?? []).flatMap((i) => Object.keys(i)))
    record(G, 'GET /api/public/members hanya {nama, institusi}', [...keys].every((k) => ['nama', 'institusi'].includes(k)), [...keys].join(','))
  } else {
    record(G, 'GET /api/public/members tanpa DB -> 503 JSON tanpa detail', pub.status === 503 && !leaks(pub.text), String(pub.status))
  }
}

// ---------- F. ukuran badan, metode, rate limit ----------
async function limitChecks() {
  const G = 'F. ukuran badan/metode/rate limit'
  const big = JSON.stringify({ nama: 'x'.repeat(11 * 1024) })
  const r1 = await req('POST', '/api/public/registrations', { headers: { origin: ORIGIN }, body: big, raw: true })
  const r2 = await req('POST', '/api/admin/login', { headers: { origin: ORIGIN }, body: JSON.stringify({ email: 'a@b.example', password: 'x'.repeat(4096) }), raw: true })
  record(G, 'badan > batas -> 413 (publik 10 KB, login 2 KB)', r1.status === 413 && r2.status === 413, `${r1.status}/${r2.status}`)
  const big2 = await req('POST', '/admin/anggota', { headers: { origin: ORIGIN, 'next-action': 'a'.repeat(42), 'content-type': 'text/plain;charset=UTF-8' }, body: 'x'.repeat(3 * 1024 * 1024), raw: true })
  record(G, 'server action 3 MB tanpa sesi -> ditolak sebelum diproses (bukan 200/5xx)', big2.status !== 200 && big2.status < 500, String(big2.status))
  const t = await rawReq('TRACE', '/')
  record(G, 'TRACE / tidak menggemakan permintaan', t.status !== 200 || !/TRACE \//.test(t.text), String(t.status))
  const ip = nextIp()
  let last = null
  for (let i = 0; i < 6; i++) {
    last = await req('POST', '/api/public/registrations', { headers: { origin: ORIGIN, 'x-forwarded-for': ip }, body: { nama: '' } })
  }
  record(G, 'rate limit POST publik per IP (ke-6 dalam 1 menit -> 429 + Retry-After)', last.status === 429 && !!last.headers.get('retry-after'), String(last.status))
}

// ---------- G. header keamanan ----------
async function headerChecks() {
  const G = 'G. header keamanan'
  const assets = (await req('GET', '/')).text.match(/\/landing\/assets\/[^"']+\.js/)?.[0]
  const classes = [
    ['situs /', '/', 'site'],
    ['situs /anggota', '/anggota', 'site'],
    ['aset landing', assets || '/landing/favicon.svg', 'asset'],
    ['404', '/tidak-ada-xyz', 'site'],
    ['API publik', '/api/public/members', 'api'],
    ['API publik 404', '/api/public/xyz', 'api'],
    ['admin login', '/admin/login', 'admin'],
    ['admin redirect', '/admin/anggota', 'admin'],
    ['API admin', '/api/admin/me', 'adminapi'],
  ]
  for (const [label, p, kind] of classes) {
    const r = await req('GET', p)
    const h = (k) => r.headers.get(k) || ''
    const miss = []
    if (h('x-content-type-options') !== 'nosniff') miss.push('nosniff')
    if (h('x-frame-options') !== 'DENY') miss.push('XFO')
    if (!h('referrer-policy')) miss.push('Referrer-Policy')
    if (kind !== 'adminapi' && kind !== 'admin' && !/camera=\(\)/.test(h('permissions-policy'))) miss.push('Permissions-Policy')
    if (kind === 'site' && !h('content-security-policy-report-only')) miss.push('CSP-RO')
    if ((kind === 'admin' || kind === 'adminapi') && !/frame-ancestors 'none'/.test(h('content-security-policy'))) miss.push('CSP frame-ancestors')
    if (h('x-powered-by')) miss.push('X-Powered-By ada')
    // HSTS (R14): minimal 1 minggu, tanpa includeSubDomains/preload sampai inventaris subdomain selesai (audit S-03).
    if (process.env.EXPECT_HSTS !== '0') {
      const hsts = h('strict-transport-security')
      if (!(Number(/max-age=(\d+)/.exec(hsts)?.[1] ?? 0) >= 604800) || /includeSubDomains|preload/i.test(hsts)) miss.push('HSTS')
    }
    if ((kind === 'admin' || kind === 'adminapi') && h('cache-control') !== 'no-store') miss.push(`no-store(${h('cache-control')})`)
    if ((kind === 'admin' || kind === 'adminapi') && !/noindex/.test(h('x-robots-tag'))) miss.push('noindex')
    if ((kind === 'api' || kind === 'adminapi') && !/noindex/.test(h('x-robots-tag'))) miss.push('X-Robots-Tag')
    if (kind === 'api' && r.status !== 200 && !/no-store/.test(h('cache-control'))) miss.push('galat no-store')
    if (kind === 'asset' && !/immutable/.test(h('cache-control'))) miss.push('immutable')
    record(G, `${label} (${p.length > 40 ? p.slice(0, 40) + '…' : p})`, miss.length === 0, miss.join(', ') || String(r.status))
  }
}

try {
  await authChecks()
  await csrfChecks()
  await injectionChecks()
  await redirectChecks()
  await exposureChecks()
  await limitChecks()
  await headerChecks()
} catch (err) {
  record('harness', 'audit berjalan tanpa galat tak terduga', false, err?.cause?.code || err?.message || 'galat')
}

let pass = 0
let fail = 0
let last = ''
for (const r of results) {
  if (r.status === 'PASS') pass++
  else fail++
  if (r.group !== last) {
    console.log(`\n== ${r.group}`)
    last = r.group
  }
  console.log(`${r.status}  ${r.name}${r.note ? `  (${r.note})` : ''}`)
}
console.log(`\nAUDIT HTTP: LULUS ${pass}, GAGAL ${fail}`)
process.exitCode = fail > 0 ? 1 : 0

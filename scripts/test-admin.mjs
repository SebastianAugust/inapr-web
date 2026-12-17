#!/usr/bin/env node
/**
 * Tes alur panel admin (R7 + modul konten R8) terhadap server yang SEDANG BERJALAN.
 *
 *   npm run build && npm start          (terminal 1; atau npm run dev)
 *   npm run test:admin                  (terminal 2; API_BASE default http://localhost:3000)
 *
 * - Tanpa MySQL: proteksi semua halaman panel (redirect ke login), aksi server tanpa sesi/asal asing ditolak,
 *   rute ekspor CSV (401/405/503), header admin, halaman tidak membocorkan data saat DB mati.
 * - Dengan MySQL (DB_* lokal di .env.local): membuat superadmin & pengurus SEMENTARA (email @r7-test.example,
 *   password acak yang tidak dicetak), login, lalu menguji: pengurus tidak bisa membuka halaman superadmin,
 *   XSS di nama tampil sebagai teks, pencarian/filter, ekspor CSV aman (R14: dengan email; tanpa member_id/nomor lama;
 *   awalan ' pada rumus),
 *   lalu menghapus data uji. Alur klik Setujui (aksi server) diuji di scripts/e2e-admin.mjs (browser headless).
 * - Tidak pernah mencetak password, token, atau isi cookie.
 */
import { randomBytes } from 'node:crypto'
import mysql from 'mysql2/promise'
import { hashPassword } from '../lib/auth/password.ts'

const BASE = (process.env.API_BASE || 'http://localhost:3000').replace(/\/+$/, '')
const ORIGIN = new URL(BASE).origin
const COOKIE_NAMES = ['__Host-inapr_admin', 'inapr_admin']
const results = []
const record = (name, ok, note = '') => results.push({ name, status: ok ? 'PASS' : 'FAIL', note })
const skip = (name, note) => results.push({ name, status: 'SKIP', note })

const IP_PREFIX = `2001:db8:${randomBytes(2).toString('hex')}:${randomBytes(2).toString('hex')}`
let ipN = 0
const nextIp = () => `${IP_PREFIX}::${(++ipN).toString(16)}`
const randomToken = () => randomBytes(32).toString('base64url')
const cookieHeader = (token) => COOKIE_NAMES.map((n) => `${n}=${token}`).join('; ')

async function req(method, path, { body, headers = {}, cookie, raw = false } = {}) {
  const h = { 'x-forwarded-for': nextIp(), ...headers }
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

function adminHeadersOk(r) {
  const cc = r.headers.get('cache-control') || ''
  const robots = r.headers.get('x-robots-tag') || ''
  return cc.includes('no-store') && robots.includes('noindex') && r.headers.get('x-frame-options') === 'DENY'
}
const isJsonErr = (r, status) => r.status === status && (r.headers.get('content-type') || '').startsWith('application/json') && r.json?.ok === false
const redirectsToLogin = (r) => [302, 303, 307, 308].includes(r.status) && new URL(r.headers.get('location') || '/', BASE).pathname === '/admin/login'

const PANEL_PAGES = [
  '/admin',
  '/admin/pendaftaran',
  '/admin/pendaftaran/1',
  '/admin/anggota',
  '/admin/anggota/baru',
  '/admin/anggota/1',
  '/admin/akun',
  '/admin/akun/1',
  '/admin/kata-sandi',
  '/admin/kegiatan',
  '/admin/kegiatan/baru',
  '/admin/kegiatan/1',
  '/admin/peserta',
  '/admin/peserta/1',
  '/admin/arsip-webinar',
  '/admin/arsip-webinar/baru',
  '/admin/arsip-webinar/1',
  '/admin/berita',
  '/admin/berita/baru',
  '/admin/berita/1',
  '/admin/publikasi',
  '/admin/publikasi/baru',
  '/admin/publikasi/1',
  '/admin/invoice',
  '/admin/invoice/baru',
  '/admin/invoice/1',
  '/admin/pengaturan-nomor',
  '/admin/audit-log',
  '/admin/antrean-email',
]

// ---------- tanpa DB ----------

async function noDbSuite() {
  let allRedirect = true
  let allHeaders = true
  for (const p of PANEL_PAGES) {
    const r = await req('GET', p)
    if (!redirectsToLogin(r)) allRedirect = false
    if (!adminHeadersOk(r)) allHeaders = false
  }
  record(`${PANEL_PAGES.length} halaman panel tanpa sesi -> redirect /admin/login`, allRedirect)
  record('redirect halaman panel membawa header admin (no-store, noindex, DENY)', allHeaders)

  // Aksi server = POST ke URL halaman. Tanpa sesi / asal asing harus ditolak sebelum menyentuh data.
  const actionHeaders = { 'next-action': 'a'.repeat(42), 'content-type': 'text/plain;charset=UTF-8' }
  let r = await req('POST', '/admin/pendaftaran/1', { body: '[]', raw: true, headers: { ...actionHeaders, origin: ORIGIN } })
  record('aksi server tanpa sesi -> redirect /admin/login (proxy)', redirectsToLogin(r), `status ${r.status}`)
  r = await req('POST', '/admin/anggota', { body: '[]', raw: true, cookie: cookieHeader(randomToken()), headers: { ...actionHeaders, origin: 'https://jahat.example' } })
  record('aksi server Origin asing -> 403', r.status === 403, `status ${r.status}`)
  r = await req('POST', '/admin/akun', { body: '[]', raw: true, cookie: cookieHeader(randomToken()), headers: actionHeaders })
  record('aksi server tanpa Origin/Sec-Fetch-Site -> 403', r.status === 403, `status ${r.status}`)

  // Ekspor CSV
  r = await req('GET', '/api/admin/members/export')
  record('GET ekspor CSV tanpa sesi -> 401 JSON', isJsonErr(r, 401), `status ${r.status}`)
  record('ekspor 401 membawa header admin', adminHeadersOk(r))
  r = await req('POST', '/api/admin/members/export', { headers: { origin: ORIGIN }, cookie: cookieHeader(randomToken()) })
  record('POST ekspor CSV -> 405', r.status === 405, `status ${r.status}`)
  r = await req('GET', '/api/admin/members/export', { cookie: cookieHeader(randomToken()) })
  if (r.status === 503) record('GET ekspor CSV token acak, DB mati -> 503 JSON', isJsonErr(r, 503))
  else record('GET ekspor CSV token acak -> 401', isJsonErr(r, 401), `status ${r.status}`)

  // Ekspor CSV peserta (R8)
  r = await req('GET', '/api/admin/participants/export?kegiatan=1')
  record('GET ekspor peserta tanpa sesi -> 401 JSON + header admin', isJsonErr(r, 401) && adminHeadersOk(r), `status ${r.status}`)
  r = await req('POST', '/api/admin/participants/export?kegiatan=1', { headers: { origin: ORIGIN }, cookie: cookieHeader(randomToken()) })
  record('POST ekspor peserta -> 405', r.status === 405, `status ${r.status}`)
  r = await req('POST', '/admin/kegiatan/1', { body: '[]', raw: true, headers: { ...actionHeaders, origin: ORIGIN } })
  record('aksi server kegiatan tanpa sesi -> redirect /admin/login (proxy)', redirectsToLogin(r), `status ${r.status}`)
  r = await req('POST', '/admin/pengaturan-nomor', { body: '[]', raw: true, cookie: cookieHeader(randomToken()), headers: { ...actionHeaders, origin: 'https://jahat.example' } })
  record('aksi server pengaturan nomor Origin asing -> 403', r.status === 403, `status ${r.status}`)

  // Cookie berformat benar tetapi DB mati: halaman tidak boleh menampilkan data, hanya pesan umum.
  r = await req('GET', '/admin/anggota', { cookie: cookieHeader(randomToken()) })
  // Galat server di dalam <Suspense> dialirkan sebagai digest; batas galat (error.tsx) merendernya di klien.
  if (r.status === 200 && (/tidak tersedia/i.test(r.text) || /digest/.test(r.text))) {
    record(
      'halaman panel saat DB mati: hanya galat umum (digest), tanpa tabel/data/detail teknis',
      !/<table/i.test(r.text) && !/Ekspor CSV/.test(r.text) && !/AdminUnavailableError|DbError|ECONNREFUSED|not_configured/.test(r.text),
    )
  } else if (redirectsToLogin(r) || /\/admin\/login/.test(r.text)) {
    record('halaman panel token acak (DB hidup) -> ke /admin/login', true)
  } else {
    record('halaman panel token acak -> pesan umum atau ke login', false, `status ${r.status}`)
  }
  record('halaman panel: tautan lewati-ke-konten & landmark', /href="#konten"/.test(r.text) && /<main[^>]+id="konten"/.test(r.text))
}

// ---------- dengan DB ----------

const DB_CASES = [
  'login superadmin & pengurus uji',
  'pengurus tidak bisa membuka /admin/akun (dialihkan, tanpa data akun)',
  'superadmin membuka /admin/akun',
  'pencarian pendaftaran (q) menemukan data uji',
  'XSS di nama tampil sebagai teks (ter-escape)',
  'daftar anggota tidak menampilkan nomor keanggotaan lama',
  'ekspor CSV: header 5 kolom (dengan email, R14), tanpa member_id/nomor lama, awalan kutip pada sel rumus',
  'R8/R15: pengurus tidak bisa membuka pengaturan nomor, audit log, antrean email (dialihkan)',
  'R8/R15: superadmin membuka pengaturan nomor, audit log, antrean email',
  'R8: XSS di tema kegiatan & judul berita tampil sebagai teks di panel',
  'R8: peserta dari POST publik tampil di daftar peserta admin',
  'R8: ekspor CSV peserta aman (header tetap, awalan kutip pada rumus)',
  'R8: berita Terbit muncul di /api/public/news & detail; Draft tidak',
]

async function login(email, password) {
  const r = await req('POST', '/api/admin/login', { body: { email, password }, headers: { origin: ORIGIN } })
  for (const sc of r.setCookies) {
    const name = sc.split('=')[0]
    if (COOKIE_NAMES.includes(name)) return `${name}=${sc.slice(name.length + 1).split(';')[0]}`
  }
  return null
}

async function dbSuite() {
  const probe = await req('POST', '/api/admin/login', {
    body: { email: `probe-${randomBytes(3).toString('hex')}@r7-test.example`, password: 'Salah-Sandi-1234' },
    headers: { origin: ORIGIN },
  })
  if (probe.status === 503) {
    for (const c of DB_CASES) skip(c, 'TIDAK DIJALANKAN: server menjawab 503 (DB tidak tersedia)')
    return
  }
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
  const tag = randomBytes(4).toString('hex')
  const supEmail = `super-${tag}@r7-test.example`
  const pengEmail = `pengurus-${tag}@r7-test.example`
  const pw = `Uji-${randomBytes(12).toString('base64url')}`
  const hash = await hashPassword(pw)
  const adminIds = []
  const memberEmails = [`xss-${tag}@r7-test.example`, `rumus-${tag}@r7-test.example`]
  const activityIds = []
  const newsSlugs = []
  try {
    for (const [email, peran] of [
      [supEmail, 'superadmin'],
      [pengEmail, 'pengurus'],
    ]) {
      const [ins] = await conn.query('INSERT INTO admins (email, nama, kata_sandi_hash, peran, aktif) VALUES (?, ?, ?, ?, 1)', [
        email,
        `Admin Uji R7 ${peran}`,
        hash,
        peran,
      ])
      adminIds.push(ins.insertId)
    }
    const supCookie = await login(supEmail, pw)
    const pengCookie = await login(pengEmail, pw)
    record(DB_CASES[0], !!supCookie && !!pengCookie)
    if (!supCookie || !pengCookie) return

    let r = await req('GET', '/admin/akun', { cookie: pengCookie })
    record(DB_CASES[1], !r.text.includes(supEmail) && !r.text.includes('Buat akun admin'), `status ${r.status}`)
    r = await req('GET', '/admin/akun', { cookie: supCookie })
    record(DB_CASES[2], r.status === 200 && r.text.includes(pengEmail) && r.text.includes('Buat akun admin'))

    // Data uji lewat API publik (sama seperti pemohon sungguhan).
    const year = new Date(Date.now() + 7 * 3600_000).getUTCFullYear()
    const xssName = `<script>alert(1)</script> Uji ${tag}`
    const formulaName = `=HYPERLINK("http://jahat.example") ${tag}`
    for (const [nama, email] of [
      [xssName, memberEmails[0]],
      [formulaName, memberEmails[1]],
    ]) {
      await req('POST', '/api/public/registrations', {
        body: { nama, email, institusi: 'Universitas Uji', tahun_daftar: year, persetujuan_privasi: true },
        headers: { origin: ORIGIN },
      })
    }
    r = await req('GET', `/admin/pendaftaran?q=${encodeURIComponent(memberEmails[0])}`, { cookie: pengCookie })
    record(DB_CASES[3], r.status === 200 && r.text.includes(memberEmails[0]) && !r.text.includes(memberEmails[1]))
    record(DB_CASES[4], r.text.includes('&lt;script&gt;alert(1)&lt;/script&gt;') && !r.text.includes('<script>alert(1)</script>'))

    r = await req('GET', `/admin/anggota?q=${tag}`, { cookie: supCookie })
    record(DB_CASES[5], r.status === 200 && !/nomor keanggotaan lama/i.test(r.text))

    r = await req('GET', `/api/admin/members/export?q=${tag}`, { cookie: pengCookie })
    const lines = r.text.replace(/^﻿/, '').split('\r\n')
    record(
      DB_CASES[6],
      r.status === 200 &&
        (r.headers.get('content-type') || '').startsWith('text/csv') &&
        /attachment/.test(r.headers.get('content-disposition') || '') &&
        lines[0] === 'nama,institusi,email,status,tahun' &&
        lines.some((l) => l.startsWith(`"'=HYPERLINK(`)) &&
        memberEmails.every((e) => r.text.includes(e)) &&
        !/INAPR-\d{4}-|nomor_keanggotaan_lama|member_id/.test(r.text),
    )

    // ---------- R8 ----------
    r = await req('GET', '/admin/pengaturan-nomor', { cookie: pengCookie })
    const r2 = await req('GET', '/admin/audit-log', { cookie: pengCookie })
    const r2b = await req('GET', '/admin/antrean-email', { cookie: pengCookie })
    const deniedPage = (x) => ([302, 303, 307, 308].includes(x.status) && new URL(x.headers.get('location') || '/', BASE).pathname === '/admin') || !/Penghitung terakhir|<table/i.test(x.text)
    record(DB_CASES[7], deniedPage(r) && deniedPage(r2) && deniedPage(r2b), `status ${r.status}/${r2.status}/${r2b.status}`)
    r = await req('GET', '/admin/pengaturan-nomor', { cookie: supCookie })
    const r3 = await req('GET', '/admin/audit-log', { cookie: supCookie })
    const r4 = await req('GET', '/admin/antrean-email', { cookie: supCookie })
    record(DB_CASES[8], r.status === 200 && /Penghitung terakhir/.test(r.text) && r3.status === 200 && /<table/.test(r3.text) && r4.status === 200 && /Antrean email/.test(r4.text))

    const xssTema = `<svg onload=alert(1)> Kegiatan ${tag}`
    const [act] = await conn.query(
      "INSERT INTO activities (jenis, tema, pendaftaran_dibuka, terbit) VALUES ('Webinar', ?, 1, 1)",
      [xssTema],
    )
    activityIds.push(act.insertId)
    const xssJudul = `<script>alert(1)</script> Berita ${tag}`
    newsSlugs.push(`r8-terbit-${tag}`, `r8-draft-${tag}`)
    await conn.query(
      "INSERT INTO news (slug, judul, tanggal, status) VALUES (?, ?, CURRENT_DATE, 'Terbit'), (?, ?, CURRENT_DATE, 'Draft')",
      [newsSlugs[0], xssJudul, newsSlugs[1], `Draft ${tag}`],
    )
    r = await req('GET', `/admin/kegiatan?q=${tag}`, { cookie: pengCookie })
    const rb = await req('GET', `/admin/berita?q=${tag}`, { cookie: pengCookie })
    record(
      DB_CASES[9],
      r.text.includes('&lt;svg onload=alert(1)&gt;') && !r.text.includes('<svg onload') &&
        rb.text.includes('&lt;script&gt;alert(1)&lt;/script&gt;') && !rb.text.includes('<script>alert(1)</script>'),
    )

    const pesertaNama = `Peserta R8 ${tag}`
    const pr = await req('POST', `/api/public/activities/${act.insertId}/register`, {
      body: { nama: pesertaNama, email: `peserta-${tag}@r7-test.example`, institusi: '=HYPERLINK("http://jahat.example")', persetujuan_privasi: true },
      headers: { origin: ORIGIN },
    })
    r = await req('GET', `/admin/peserta/${act.insertId}`, { cookie: pengCookie })
    record(DB_CASES[10], pr.status === 200 && r.status === 200 && r.text.includes(pesertaNama), `register ${pr.status}`)

    r = await req('GET', `/api/admin/participants/export?kegiatan=${act.insertId}`, { cookie: pengCookie })
    const plines = r.text.replace(/^\uFEFF/, '').split('\r\n')
    record(
      DB_CASES[11],
      r.status === 200 && plines[0] === 'nama,email,institusi,status_kehadiran,terdaftar' && plines.some((l) => l.includes(`"'=HYPERLINK(`)),
    )

    const pubList = await req('GET', '/api/public/news')
    const det = await req('GET', `/api/public/news/${newsSlugs[0]}`)
    const detDraft = await req('GET', `/api/public/news/${newsSlugs[1]}`)
    const slugsInList = (pubList.json?.items ?? []).map((n) => n.slug)
    record(
      DB_CASES[12],
      det.status === 200 && detDraft.status === 404 && !slugsInList.includes(newsSlugs[1]),
      'cache publik maks. 60 dtk bila data disisipkan langsung lewat SQL (tanpa updateTag)',
    )
  } finally {
    if (activityIds.length) {
      await conn.query(`DELETE FROM activity_participants WHERE kegiatan_id IN (${activityIds.map(() => '?').join(',')})`, activityIds)
      await conn.query(`DELETE FROM activities WHERE id IN (${activityIds.map(() => '?').join(',')})`, activityIds)
    }
    if (newsSlugs.length) await conn.query(`DELETE FROM news WHERE slug IN (${newsSlugs.map(() => '?').join(',')})`, newsSlugs)
    await conn.query('DELETE FROM members WHERE email IN (?, ?)', memberEmails)
    if (adminIds.length) await conn.query(`DELETE FROM admins WHERE id IN (${adminIds.map(() => '?').join(',')})`, adminIds)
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

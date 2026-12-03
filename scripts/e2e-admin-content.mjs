#!/usr/bin/env node
/**
 * Verifikasi end-to-end modul konten panel admin (R8) dengan browser headless (CDP, tanpa dependency).
 * Server harus SEDANG BERJALAN (npm start / npm run dev).
 *
 *   npm run test:e2e-admin-content      (API_BASE default http://localhost:3000; BROWSER_PATH opsional)
 *
 * Alur (butuh MySQL lokal, DB_* di .env.local), semua lewat formulir panel (server action sungguhan):
 *   superadmin SEMENTARA (password acak, tidak dicetak) -> login ->
 *   1) tulis berita Terbit -> muncul di GET /api/public/news dan /api/public/news/{slug} (+ halaman /berita/{slug});
 *   2) tulis berita Draft -> TIDAK muncul (daftar) dan detail 404;
 *   3) buat kegiatan (pendaftaran dibuka + terbit) -> POST /api/public/activities/{id}/register ->
 *      peserta tampil di /admin/peserta/{id}; nama berisi HTML tampil sebagai teks;
 *   4) ekspor CSV peserta (sesi browser): header tetap, sel rumus diawali kutip;
 *   5) hapus kegiatan berpeserta -> ditolak dengan saran sembunyikan.
 *   Data uji dihapus di akhir.
 * Tanpa DB: hanya memastikan harness berjalan; langkah lain "TIDAK DIJALANKAN".
 */
import { randomBytes } from 'node:crypto'
import mysql from 'mysql2/promise'
import { hashPassword } from '../lib/auth/password.ts'
import { findBrowser, launch, loginViaForm } from './cdp-browser.mjs'

const BASE = (process.env.API_BASE || 'http://localhost:3000').replace(/\/+$/, '')
const ORIGIN = new URL(BASE).origin
const results = []
const record = (name, ok, note = '') => results.push({ name, status: ok ? 'PASS' : 'FAIL', note })
const skip = (name, note) => results.push({ name, status: 'SKIP', note })

const DB_STEPS = [
  'login superadmin uji',
  'berita Terbit dibuat lewat formulir -> muncul di GET /api/public/news',
  'berita Terbit -> GET /api/public/news/{slug} 200',
  'berita Draft -> tidak muncul di /api/public/news, detail 404',
  'kegiatan (pendaftaran dibuka, terbit) dibuat lewat formulir',
  'POST peserta lewat API publik -> tampil di daftar peserta admin (HTML ter-escape)',
  'ekspor CSV peserta aman (header tetap, awalan kutip pada rumus)',
  'hapus kegiatan berpeserta ditolak (saran sembunyikan)',
]

async function main() {
  const browserPath = findBrowser()
  if (!browserPath) {
    skip('browser headless tersedia', 'TIDAK DIJALANKAN: Chrome/Edge tidak ditemukan (atur BROWSER_PATH)')
    for (const s of DB_STEPS) skip(s, 'TIDAK DIJALANKAN: tanpa browser')
    return
  }
  const { page, close } = await launch(browserPath)
  try {
    const probe = await fetch(`${BASE}/api/admin/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN },
      body: JSON.stringify({ email: `probe-${randomBytes(3).toString('hex')}@r8-test.example`, password: 'Salah-Sandi-1234' }),
    })
    const host = process.env.DB_HOST || '127.0.0.1'
    const dbReady = probe.status !== 503 && process.env.DB_USER && process.env.DB_NAME && ['127.0.0.1', 'localhost', '::1'].includes(host)
    if (!dbReady) {
      await page.goto(`${BASE}/admin/berita/baru`)
      const atLogin = await page.waitFor('location.pathname === "/admin/login" && !!document.querySelector("#login-email")')
      record('harness browser: /admin/berita/baru tanpa sesi -> formulir login', atLogin)
      for (const s of DB_STEPS) skip(s, 'TIDAK DIJALANKAN: DB tidak tersedia (login 503 / DB_* tidak diatur)')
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
    const email = `e2e-${tag}@r8-test.example`
    const pw = `Uji-${randomBytes(12).toString('base64url')}`
    const slugs = []
    let activityId = null
    let adminId = null
    try {
      const [ins] = await conn.query(
        "INSERT INTO admins (email, nama, kata_sandi_hash, peran, aktif) VALUES (?, 'Admin E2E R8', ?, 'superadmin', 1)",
        [email, await hashPassword(pw)],
      )
      adminId = ins.insertId
      await loginViaForm(page, BASE, email, pw)
      record(DB_STEPS[0], await page.waitFor('location.pathname === "/admin"'))

      // 1) berita Terbit
      const createNews = async (judul, status) => {
        await page.goto(`${BASE}/admin/berita/baru`)
        await page.waitFor('document.querySelector("#news-new-judul")')
        await page.fill('#news-new-judul', judul)
        await page.fill('#news-new-isi', `Paragraf satu ${tag}.\n\nParagraf dua <b>tebal</b>.`)
        await page.fill('#news-new-status', status)
        await page.clickButton('Simpan berita')
        await page.waitFor('/^\\/admin\\/berita\\/\\d+$/.test(location.pathname)')
        const text = await page.text()
        const slug = /dengan slug (\S+)\./.exec(text)?.[1] ?? null
        if (slug) slugs.push(slug)
        return slug
      }
      const pubSlug = await createNews(`Berita Terbit E2E ${tag}`, 'Terbit')
      const list = await fetch(`${BASE}/api/public/news`).then((r) => r.json()).catch(() => null)
      const items = Array.isArray(list) ? list : (list?.items ?? [])
      record(DB_STEPS[1], !!pubSlug && items.some((n) => n.slug === pubSlug))
      const det = await fetch(`${BASE}/api/public/news/${pubSlug}`)
      const page2 = await fetch(`${BASE}/berita/${pubSlug}`)
      record(DB_STEPS[2], det.status === 200 && page2.status === 200, `api ${det.status}, halaman ${page2.status}`)

      // 2) berita Draft
      const draftSlug = await createNews(`Berita Draft E2E ${tag}`, 'Draft')
      const list2 = await fetch(`${BASE}/api/public/news`).then((r) => r.json()).catch(() => null)
      const items2 = Array.isArray(list2) ? list2 : (list2?.items ?? [])
      const det2 = await fetch(`${BASE}/api/public/news/${draftSlug}`)
      record(DB_STEPS[3], !!draftSlug && !items2.some((n) => n.slug === draftSlug) && det2.status === 404, `detail ${det2.status}`)

      // 3) kegiatan + peserta via API publik
      await page.goto(`${BASE}/admin/kegiatan/baru`)
      await page.waitFor('document.querySelector("#act-new-tema")')
      await page.fill('#act-new-jenis', 'Webinar')
      await page.fill('#act-new-tema', `Kegiatan E2E ${tag}`)
      await page.check('#act-new-daftar', true)
      await page.check('#act-new-terbit', true)
      await page.clickButton('Buat kegiatan')
      await page.waitFor('/^\\/admin\\/kegiatan\\/\\d+$/.test(location.pathname)')
      activityId = Number(/\/admin\/kegiatan\/(\d+)/.exec(await page.eval('location.pathname'))?.[1] ?? 0) || null
      record(DB_STEPS[4], !!activityId)

      const pesertaNama = `<img src=x onerror=alert(1)> Peserta ${tag}`
      const formulaInst = '=HYPERLINK("http://jahat.example")'
      const reg = await fetch(`${BASE}/api/public/activities/${activityId}/register`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN },
        body: JSON.stringify({ nama: pesertaNama, email: `peserta-${tag}@r8-test.example`, institusi: formulaInst, persetujuan_privasi: true }),
      })
      await page.goto(`${BASE}/admin/peserta/${activityId}`)
      await page.waitFor(`document.body.innerText.includes(${JSON.stringify(`Peserta ${tag}`)})`)
      const shownAsText = await page.eval(
        `document.body.innerText.includes(${JSON.stringify(pesertaNama)}) && !document.querySelector('main img')`,
      )
      record(DB_STEPS[5], reg.status === 200 && shownAsText, `register ${reg.status}`)

      // 4) ekspor CSV dengan sesi browser (same-origin)
      const csv = await page.eval(`fetch('/api/admin/participants/export?kegiatan=${activityId}').then((r) => r.text())`)
      const lines = String(csv).replace(/^﻿/, '').split('\r\n')
      record(
        DB_STEPS[6],
        lines[0] === 'nama,email,institusi,status_kehadiran,terdaftar' && lines.some((l) => l.includes(`"'=HYPERLINK(`)),
      )

      // 5) hapus kegiatan berpeserta -> ditolak
      await page.goto(`${BASE}/admin/kegiatan/${activityId}`)
      await page.waitFor('[...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "Hapus kegiatan")')
      await page.clickButton('Hapus kegiatan')
      await page.waitFor('[...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "Ya, hapus permanen")')
      await page.clickButton('Ya, hapus permanen')
      const refused = await page.waitFor('/tidak dapat dihapus/.test(document.body.innerText)')
      const [still] = await conn.query('SELECT COUNT(*) AS n FROM activities WHERE id = ?', [activityId])
      record(DB_STEPS[7], refused && Number(still[0]?.n) === 1)
    } finally {
      if (activityId) {
        await conn.query('DELETE i FROM invoices i JOIN activity_participants p ON p.id = i.peserta_id WHERE p.kegiatan_id = ?', [activityId])
        await conn.query('DELETE FROM activity_participants WHERE kegiatan_id = ?', [activityId])
        await conn.query('DELETE FROM activities WHERE id = ?', [activityId])
      }
      if (slugs.length) await conn.query(`DELETE FROM news WHERE slug IN (${slugs.map(() => '?').join(',')})`, slugs)
      if (adminId) await conn.query('DELETE FROM admins WHERE id = ?', [adminId])
      await conn.end()
    }
  } finally {
    await close()
  }
}

try {
  await main()
} catch (err) {
  record('e2e berjalan tanpa galat tak terduga', false, err?.message || err?.name || 'galat')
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

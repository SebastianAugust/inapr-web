#!/usr/bin/env node
/**
 * Verifikasi end-to-end panel admin (R7) dengan browser headless lewat Chrome DevTools Protocol (tanpa dependency:
 * WebSocket bawaan Node + Chrome/Edge yang sudah terpasang). Server harus SEDANG BERJALAN (npm start / npm run dev).
 *
 *   npm run test:e2e-admin          (API_BASE default http://localhost:3000; BROWSER_PATH opsional)
 *
 * Alur (butuh MySQL lokal, DB_* di .env.local):
 *   buat superadmin SEMENTARA (password acak, tidak dicetak) -> login lewat formulir -> dasbor ->
 *   POST /api/public/registrations (data palsu) -> buka detail pendaftaran -> klik Setujui -> konfirmasi ->
 *   Member ID tampil -> muat ulang: tombol aksi hilang (tidak bisa setujui dua kali) -> nama muncul di
 *   GET /api/public/members -> hapus data uji.
 * Tanpa DB: hanya memastikan harness browser berjalan (halaman login, kirim formulir -> pesan "tidak tersedia");
 * langkah lain dilaporkan "TIDAK DIJALANKAN".
 */
import { randomBytes } from 'node:crypto'
import mysql from 'mysql2/promise'
import { hashPassword } from '../lib/auth/password.ts'
import { findBrowser, launch, loginViaForm as login } from './cdp-browser.mjs'

const BASE = (process.env.API_BASE || 'http://localhost:3000').replace(/\/+$/, '')
const ORIGIN = new URL(BASE).origin
const results = []
const record = (name, ok, note = '') => results.push({ name, status: ok ? 'PASS' : 'FAIL', note })
const skip = (name, note) => results.push({ name, status: 'SKIP', note })

const loginViaForm = (page, email, password) => login(page, BASE, email, password)

const DB_STEPS = [
  'login lewat formulir -> dasbor',
  'pendaftaran (POST /api/public/registrations) tampil di panel',
  'klik Setujui + konfirmasi -> Member ID tampil',
  'muat ulang: tombol Setujui hilang (tidak bisa setujui dua kali)',
  'anggota muncul di GET /api/public/members',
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
      body: JSON.stringify({ email: `probe-${randomBytes(3).toString('hex')}@r7-test.example`, password: 'Salah-Sandi-1234' }),
    })
    const host = process.env.DB_HOST || '127.0.0.1'
    const dbReady = probe.status !== 503 && process.env.DB_USER && process.env.DB_NAME && ['127.0.0.1', 'localhost', '::1'].includes(host)

    if (!dbReady) {
      await loginViaForm(page, 'tanpa-db@r7-test.example', 'Kata-Sandi-Uji-1234')
      const shown = await page.waitFor('/tidak tersedia|salah/i.test(document.querySelector("#login-error")?.textContent || "")')
      record('harness browser: halaman login dimuat, formulir terkirim, pesan galat tampil (aria-live)', shown)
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
    const email = `e2e-${tag}@r7-test.example`
    const pw = `Uji-${randomBytes(12).toString('base64url')}`
    const memberEmail = `pemohon-${tag}@r7-test.example`
    const memberName = `Pemohon Uji ${tag}`
    let adminId = null
    try {
      const [ins] = await conn.query(
        "INSERT INTO admins (email, nama, kata_sandi_hash, peran, aktif) VALUES (?, 'Admin E2E R7', ?, 'superadmin', 1)",
        [email, await hashPassword(pw)],
      )
      adminId = ins.insertId
      await loginViaForm(page, email, pw)
      record(DB_STEPS[0], await page.waitFor('location.pathname === "/admin" && /Dasbor/.test(document.body.innerText)'))

      const year = new Date(Date.now() + 7 * 3600_000).getUTCFullYear()
      await fetch(`${BASE}/api/public/registrations`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: ORIGIN },
        body: JSON.stringify({ nama: memberName, email: memberEmail, institusi: 'Universitas Uji', tahun_daftar: year, persetujuan_privasi: true }),
      })
      const [rows] = await conn.query(
        'SELECT r.id FROM registrations r JOIN members m ON m.id = r.anggota_id WHERE m.email = ? LIMIT 1',
        [memberEmail],
      )
      const regId = rows[0]?.id
      await page.goto(`${BASE}/admin/pendaftaran?q=${encodeURIComponent(memberEmail)}`)
      record(DB_STEPS[1], !!regId && (await page.waitFor(`document.body.innerText.includes(${JSON.stringify(memberName)})`)))

      await page.goto(`${BASE}/admin/pendaftaran/${regId}`)
      await page.waitFor('[...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "Setujui")')
      await page.clickButton('Setujui')
      await page.waitFor('[...document.querySelectorAll("button")].some((b) => b.textContent.trim().startsWith("Ya, setujui"))')
      await page.clickButton('Ya, setujui dan terbitkan Member ID')
      const approved = await page.waitFor('/Member ID terbit: \\S+/.test(document.body.innerText)')
      const text = await page.text()
      const memberId = /Member ID terbit: (\S+)/.exec(text)?.[1] ?? ''
      record(DB_STEPS[2], approved && memberId.length > 0)

      await page.goto(`${BASE}/admin/pendaftaran/${regId}`)
      await page.waitFor('/Disetujui/.test(document.body.innerText)')
      const hasApprove = await page.eval('[...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "Setujui")')
      const [ids] = await conn.query('SELECT COUNT(*) AS n FROM members WHERE member_id = ?', [memberId])
      record(DB_STEPS[3], !hasApprove && Number(ids[0]?.n) === 1)

      const pub = await fetch(`${BASE}/api/public/members`).then((r) => r.json())
      const list = Array.isArray(pub) ? pub : (pub?.items ?? pub?.data ?? [])
      record(DB_STEPS[4], JSON.stringify(list).includes(memberName))
    } finally {
      await conn.query('DELETE FROM members WHERE email = ?', [memberEmail])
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

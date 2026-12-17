// Tes unit email (R15): isi email, anti header-injection, konfigurasi SMTP, kirim ke server SMTP TIRUAN lokal,
// log tanpa alamat. Tanpa DB, tanpa SMTP nyata.
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { composeMemberApproved, composeMemberRejected, composePasswordReset, escapeHtml, headerSafe } from '../lib/mail-templates.ts'
import { isSafeAddress, isSafeMailbox, mailErrorCode, sendMail, smtpConfigFromEnv, type SmtpConfig } from '../lib/mailer.ts'
import { decideAdminAccess, isPublicAdminPath } from '../lib/auth/request-guard.ts'
import { navFor, requiredRoleFor } from '../lib/admin/nav.ts'
import { startFakeSmtp } from './helpers/fake-smtp.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/** Menangkap console.* selama fn berjalan. */
async function captureLogs<T>(fn: () => Promise<T>): Promise<{ result: T; logs: string }> {
  const lines: string[] = []
  const orig = { log: console.log, info: console.info, warn: console.warn, error: console.error }
  const grab = (...args: unknown[]) => lines.push(args.map((a) => (typeof a === 'string' ? a : JSON.stringify(a))).join(' '))
  console.log = console.info = console.warn = console.error = grab
  try {
    return { result: await fn(), logs: lines.join('\n') }
  } finally {
    Object.assign(console, orig)
  }
}

describe('isi email', () => {
  test('HTML: nama/alasan/Member ID di-escape; tanpa gambar, skrip, atau sumber eksternal', () => {
    const nama = '<script>alert(1)</script> "Budi" & \'Ani\''
    const a = composeMemberApproved(nama, 'INAPR-2026-001')
    const r = composeMemberRejected(nama, 'Bukti <b>bayar</b>\r\nbelum ada & "kabur"')
    for (const m of [a, r]) {
      assert.ok(!m.html.includes('<script>'))
      assert.ok(m.html.includes('&lt;script&gt;alert(1)&lt;/script&gt; &quot;Budi&quot; &amp; &#39;Ani&#39;'))
      assert.ok(!/<img|<link|<iframe|src=|url\(|https?:\/\//i.test(m.html), 'tanpa aset/pelacak eksternal')
      assert.ok(m.teks.includes('<script>alert(1)</script>'), 'teks biasa apa adanya (bukan HTML)')
      assert.match(m.html, /^<!DOCTYPE html>/)
      assert.match(m.html, /lang="id"/)
    }
    assert.ok(a.teks.includes('Member ID Anda: INAPR-2026-001') && a.html.includes('INAPR-2026-001'))
    assert.ok(r.html.includes('Bukti &lt;b&gt;bayar&lt;/b&gt;<br>belum ada &amp; &quot;kabur&quot;'))
    assert.ok(r.teks.includes('Bukti <b>bayar</b>\nbelum ada'))
  })
  test('subjek tetap (tanpa nilai pengguna) dan bebas CR/LF', () => {
    const a = composeMemberApproved('X\r\nBcc: korban@contoh.test', 'INAPR-1')
    const r = composeMemberRejected('X\r\nBcc: korban@contoh.test', 'a\r\nBcc: b@contoh.test')
    for (const m of [a, r]) assert.ok(!/[\r\n]/.test(m.subjek) && !m.subjek.includes('Bcc'))
    // Nama satu baris di badan: CR/LF menjadi spasi.
    assert.ok(a.teks.startsWith('Yth. X Bcc: korban@contoh.test,'))
  })
  test('reset: tautan di-escape, masa berlaku disebut', () => {
    const m = composePasswordReset('Admin', 'https://inapr.example/admin/atur-ulang/abc_DEF-123', 30)
    assert.ok(m.teks.includes('https://inapr.example/admin/atur-ulang/abc_DEF-123'))
    assert.ok(m.html.includes('<a href="https://inapr.example/admin/atur-ulang/abc_DEF-123">'))
    assert.match(m.teks, /30 menit/)
    assert.ok(!/<img/i.test(m.html))
  })
  test('escapeHtml & headerSafe', () => {
    assert.equal(escapeHtml(`<a href="x">'&'</a>`), '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;')
    assert.equal(headerSafe('Halo\r\nBcc: x@y.z\u0000 ok'), 'Halo Bcc: x@y.z ok')
    assert.equal(headerSafe('a'.repeat(500)).length, 200)
  })
})

describe('konfigurasi SMTP', () => {
  test('tanpa SMTP_HOST -> not_configured; MAIL_FROM wajib', () => {
    assert.deepEqual(smtpConfigFromEnv({}), { ok: false, reason: 'not_configured' })
    assert.deepEqual(smtpConfigFromEnv({ SMTP_HOST: 'smtp.contoh.test' }), { ok: false, reason: 'invalid', field: 'MAIL_FROM' })
  })
  test('port/secure bawaan, requireTLS untuk host non-lokal', () => {
    const base = { SMTP_HOST: 'smtp.contoh.test', MAIL_FROM: 'INAPR <noreply@contoh.test>' }
    const a = smtpConfigFromEnv(base)
    assert.ok(a.ok && a.config.port === 587 && !a.config.secure && a.config.requireTLS)
    const b = smtpConfigFromEnv({ ...base, SMTP_SECURE: 'true' })
    assert.ok(b.ok && b.config.port === 465 && b.config.secure && !b.config.requireTLS)
    const c = smtpConfigFromEnv({ ...base, SMTP_HOST: '127.0.0.1', SMTP_PORT: '2525' })
    assert.ok(c.ok && c.config.port === 2525 && !c.config.requireTLS)
    assert.equal(smtpConfigFromEnv({ ...base, SMTP_PORT: '99999' }).ok, false)
    assert.equal(smtpConfigFromEnv({ ...base, SMTP_SECURE: 'mungkin' }).ok, false)
    assert.equal(smtpConfigFromEnv({ ...base, SMTP_USER: 'u' }).ok, false, 'user tanpa password ditolak')
    assert.equal(smtpConfigFromEnv({ ...base, MAIL_FROM: 'a@b.test\r\nBcc: c@d.test' }).ok, false)
    assert.equal(smtpConfigFromEnv({ ...base, MAIL_REPLY_TO: 'bukan-email' }).ok, false)
  })
  test('alamat aman: tolak CR/LF, koma, titik koma, sudut', () => {
    assert.ok(isSafeAddress('anggota.baru+x@contoh.test'))
    for (const bad of ['a@b.test\r\nBcc: c@d.test', 'a@b.test,c@d.test', 'a@b.test;c@d.test', '<a@b.test>', 'a b@c.test', 'tanpa-at', '']) {
      assert.equal(isSafeAddress(bad), false, JSON.stringify(bad))
    }
    assert.ok(isSafeMailbox('INAPR <noreply@contoh.test>'))
    assert.equal(isSafeMailbox('INAPR\r\n <noreply@contoh.test>'), false)
  })
  test('kode galat singkat tanpa pesan mentah', () => {
    const err = Object.assign(new Error('550 mailbox korban@contoh.test tidak ada'), { code: 'EENVELOPE', responseCode: 550 })
    assert.equal(mailErrorCode(err), 'EENVELOPE 550')
    assert.equal(mailErrorCode(new Error('x@y.z')), 'EUNKNOWN')
    assert.equal(mailErrorCode({ code: 'bukan kode @' }), 'EUNKNOWN')
  })
})

describe('kirim ke SMTP tiruan', () => {
  let smtp: Awaited<ReturnType<typeof startFakeSmtp>>
  let config: SmtpConfig
  before(async () => {
    smtp = await startFakeSmtp()
    const r = smtpConfigFromEnv({ SMTP_HOST: '127.0.0.1', SMTP_PORT: String(smtp.port), MAIL_FROM: 'INAPR Uji <noreply@contoh.test>', MAIL_REPLY_TO: 'sekretariat@contoh.test' })
    assert.ok(r.ok)
    config = r.config
  })
  after(async () => {
    await smtp?.close()
  })

  test('email tertangkap: satu penerima, teks + HTML, Reply-To, Auto-Submitted', async () => {
    const m = composeMemberApproved('Calon Anggota', 'INAPR-2026-042')
    const { result, logs } = await captureLogs(() => sendMail({ to: 'calon@contoh.test', subject: m.subjek, text: m.teks, html: m.html }, config))
    assert.deepEqual(result, { ok: true })
    const got = await smtp.waitFor((x: { rcptTo: string[] }) => x.rcptTo.includes('calon@contoh.test'))
    assert.ok(got)
    assert.deepEqual(got.rcptTo, ['calon@contoh.test'])
    assert.equal(got.mailFrom, 'noreply@contoh.test')
    assert.ok(got.text.includes('INAPR-2026-042'))
    assert.match(got.headers['content-type'][0], /multipart\/alternative/)
    assert.ok(got.headers['reply-to'][0].includes('sekretariat@contoh.test'))
    assert.equal(got.headers['auto-submitted'][0], 'auto-generated')
    assert.ok(!logs.includes('@'), 'log tanpa alamat')
  })

  test('header-injection lewat subjek/nama tidak menambah header atau penerima', async () => {
    const before = smtp.messages.length
    const nama = 'Jahat\r\nBcc: korban@contoh.test\r\nSubject: palsu'
    const m = composeMemberRejected(nama, 'alasan\r\nBcc: korban2@contoh.test')
    const r = await sendMail({ to: 'target@contoh.test', subject: `${m.subjek}\r\nBcc: korban3@contoh.test`, text: m.teks, html: m.html }, config)
    assert.deepEqual(r, { ok: true })
    const got = smtp.messages[before]
    assert.deepEqual(got.rcptTo, ['target@contoh.test'])
    assert.equal(got.headers.bcc, undefined)
    assert.equal(got.headers.subject.length, 1)
    assert.ok(!got.headers.subject[0].includes('palsu'))
  })

  test('alamat penerima berbahaya tidak dikirim (EADDRESS)', async () => {
    const before = smtp.messages.length
    const r = await sendMail({ to: 'a@contoh.test\r\nBcc: b@contoh.test', subject: 's', text: 't' }, config)
    assert.deepEqual(r, { ok: false, galat: 'EADDRESS' })
    assert.deepEqual(await sendMail({ to: 'a@contoh.test,b@contoh.test', subject: 's', text: 't' }, config), { ok: false, galat: 'EADDRESS' })
    assert.equal(smtp.messages.length, before)
  })

  test('SMTP mati -> { ok:false } dengan kode singkat, tanpa melempar, tanpa alamat', async () => {
    const dead = await startFakeSmtp()
    const port = dead.port
    await dead.close()
    const r = await sendMail({ to: 'x@contoh.test', subject: 's', text: 't' }, { ...config, port })
    assert.equal(r.ok, false)
    if (!r.ok) {
      assert.match(r.galat, /^[A-Z][A-Z0-9_]+( \d{3})?$/)
      assert.ok(!r.galat.includes('@'))
    }
    assert.deepEqual(await sendMail({ to: 'x@contoh.test', subject: 's', text: 't' }, null), { ok: false, galat: 'ENOTCONFIGURED' })
  })
})

describe('akses rute lupa kata sandi & antrean email', () => {
  test('halaman/API reset boleh tanpa sesi; sub-path & path lain tetap butuh sesi', () => {
    for (const p of ['/admin/lupa-sandi', '/api/admin/lupa-sandi', '/api/admin/atur-ulang', '/admin/atur-ulang/abcDEF_-123']) {
      assert.ok(isPublicAdminPath(p), p)
    }
    for (const p of ['/admin/atur-ulang', '/admin/atur-ulang/a/b', '/admin/atur-ulang/%3Cx%3E', '/admin/antrean-email', '/api/admin/lupa-sandi/x']) {
      assert.equal(isPublicAdminPath(p), false, p)
    }
    const h = { get: (n: string) => (n === 'origin' ? 'https://jahat.test' : null) }
    assert.equal(decideAdminAccess({ method: 'POST', pathname: '/api/admin/lupa-sandi', cookieValue: undefined, headers: h }).action, 'json')
  })
  test('antrean email hanya superadmin', () => {
    assert.equal(requiredRoleFor('/admin/antrean-email'), 'superadmin')
    assert.ok(!navFor('pengurus').some((i) => i.href === '/admin/antrean-email'))
    assert.ok(navFor('superadmin').some((i) => i.href === '/admin/antrean-email'))
    const src = readFileSync(path.join(ROOT, 'app', 'admin', '(panel)', 'antrean-email', 'page.tsx'), 'utf8')
    assert.ok(!/\bisi\b|isi_html/.test(src.replace(/\/\/.*$/gm, '')), 'halaman tidak membaca isi email')
  })
  test('formulir publik tidak mengirim email (anti penyalahgunaan sebagai pengirim spam)', () => {
    for (const f of ['lib/registrations.ts', 'lib/webinar_registrations.ts', 'app/api/public/registrations/route.ts', 'app/api/public/activities/[id]/register/route.ts']) {
      const src = readFileSync(path.join(ROOT, ...f.split('/')), 'utf8')
      assert.ok(!/from ['"][^'"]*(mailer|email-outbox|nodemailer|password-reset)['"]|sendMail\(|enqueueEmail\(/.test(src), f)
    }
  })
})

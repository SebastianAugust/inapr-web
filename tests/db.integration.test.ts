// Tes integrasi terhadap MySQL/MariaDB LOKAL. Jalankan: npm run test:db
// - Membaca DB_* dari env (.env.local / .env). Bila server tidak bisa dihubungi, seluruh suite DI-SKIP
//   dengan alasan "TIDAK DIJALANKAN" (bukan lulus).
// - Memakai database terpisah DB_TEST_NAME (default `${DB_NAME}_test`, wajib berakhiran _test) yang dibuat,
//   dimigrasi, lalu DIHAPUS di akhir. Database utama tidak disentuh.
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import os from 'node:os'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { connect, dbConfigFromEnv, runMigrations } from '../scripts/migrate.mjs'
import { startFakeSmtp } from './helpers/fake-smtp.mjs'
import * as fx from './helpers/upload-fixtures.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
for (const name of ['.env.local', '.env']) {
  const file = path.join(ROOT, name)
  if (existsSync(file)) process.loadEnvFile(file)
}

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '::1'])
const host = process.env.DB_HOST || '127.0.0.1'
const port = Number(process.env.DB_PORT || 3306)
const testDb = process.env.DB_TEST_NAME || `${process.env.DB_NAME || 'inapr'}_test`

function portOpen(h: string, p: number, timeoutMs = 1500): Promise<boolean> {
  return new Promise((resolve) => {
    const s = net.connect({ host: h, port: p })
    const done = (v: boolean) => {
      s.destroy()
      resolve(v)
    }
    s.setTimeout(timeoutMs, () => done(false))
    s.once('connect', () => done(true))
    s.once('error', () => done(false))
  })
}

async function skipReason(): Promise<string | false> {
  if (process.env.NODE_ENV === 'production') return 'TIDAK DIJALANKAN: NODE_ENV=production'
  if (!process.env.DB_USER) return 'TIDAK DIJALANKAN: DB_USER tidak diatur (.env.local tidak ada?)'
  if (!LOCAL_HOSTS.has(host) && process.env.DB_TEST_ALLOW_REMOTE !== '1') return `TIDAK DIJALANKAN: DB_HOST bukan lokal`
  if (!/^[A-Za-z0-9_]{1,60}_test$/.test(testDb)) return 'TIDAK DIJALANKAN: DB_TEST_NAME harus [A-Za-z0-9_] dan berakhiran _test'
  if (!(await portOpen(host, port))) return `TIDAK DIJALANKAN: MySQL tidak tersedia di ${host}:${port}`
  return false
}

const skip = await skipReason()
if (skip) console.log(`[test:db] ${skip}`)

type Lib = {
  db: typeof import('../lib/db.ts')
  idgen: typeof import('../lib/id_generator.ts')
  members: typeof import('../lib/members.ts')
  regs: typeof import('../lib/registrations.ts')
  webinar: typeof import('../lib/webinar_registrations.ts')
}

type Conn = Awaited<ReturnType<typeof connect>>

/** Menjalankan fn dengan koneksi yang SELALU ditutup (juga saat galat), agar proses tidak menggantung. */
async function withConn<T>(database: string, fn: (c: Conn) => Promise<T>): Promise<T> {
  const c = await connect(dbConfigFromEnv({ database }))
  try {
    return await fn(c)
  } finally {
    await c.end().catch(() => c.destroy())
  }
}

/** Galat persiapan DB uji dengan pesan jelas (tanpa rahasia): kode MySQL + petunjuk hak akses. */
function setupError(step: string, err: unknown): Error {
  const e = err as { code?: string; message?: string }
  const hint =
    e?.code === 'ER_DBACCESS_DENIED_ERROR' || e?.code === 'ER_ACCESS_DENIED_ERROR'
      ? ` Petunjuk: user DB butuh hak atas database uji, mis. (dijalankan root): GRANT ALL PRIVILEGES ON \`${testDb}\`.* TO '<DB_USER>'@'<host>';`
      : ''
  return new Error(`[test:db] gagal ${step} (${e?.code ?? 'galat'}): ${e?.message ?? String(err)}.${hint}`)
}

describe('integrasi MySQL', { skip }, () => {
  let lib: Lib
  let adminId = 0

  before(async () => {
    try {
      await withConn('', async (admin) => {
        await admin.query(`DROP DATABASE IF EXISTS \`${testDb}\``)
        await admin.query(`CREATE DATABASE \`${testDb}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`)
      })
    } catch (err) {
      const e = setupError(`membuat database uji \`${testDb}\``, err)
      console.error(e.message)
      throw e
    }
    await withConn(testDb, async (conn) => {
      await runMigrations(conn, { log: () => {} })
      // Migrasi kedua kali tidak menjalankan apa pun (tercatat di schema_migrations).
      assert.deepEqual(await runMigrations(conn, { log: () => {} }), [])
    })

    process.env.DB_NAME = testDb // pool lib dibuat malas, setelah baris ini
    lib = {
      db: await import('../lib/db.ts'),
      idgen: await import('../lib/id_generator.ts'),
      members: await import('../lib/members.ts'),
      regs: await import('../lib/registrations.ts'),
      webinar: await import('../lib/webinar_registrations.ts'),
    }
    const res = await lib.db.run(
      "INSERT INTO admins (email, nama, kata_sandi_hash, peran) VALUES ('admin@contoh.test', 'Admin Tes', 'bukan-hash-nyata', 'pengurus')",
    )
    adminId = res.insertId
  })

  after(async () => {
    if (lib) await lib.db.closePool().catch(() => {})
    try {
      await withConn('', (admin) => admin.query(`DROP DATABASE IF EXISTS \`${testDb}\``))
    } catch (err) {
      // Jangan menimpa galat asli dari before/tes; cukup laporkan.
      console.error(setupError(`menghapus database uji \`${testDb}\``, err).message)
    }
  })

  test('(a) 20 pembuatan nomor paralel -> 20 nomor unik berurutan', async () => {
    await lib.db.run("INSERT INTO number_settings (jenis, pola, penghitung_terakhir) VALUES ('tes_paralel', 'T-[TAHUN]-[NOMOR]', 0)")
    const ids = await Promise.all(
      Array.from({ length: 20 }, () => lib.db.tx((t) => lib.idgen.generateNumber(t, 'tes_paralel', 2026))),
    )
    const expected = Array.from({ length: 20 }, (_, i) => `T-2026-${String(i + 1).padStart(3, '0')}`)
    assert.equal(new Set(ids).size, 20)
    assert.deepEqual([...ids].sort(), expected)
    const [row] = await lib.db.query<{ n: number }>("SELECT penghitung_terakhir AS n FROM number_settings WHERE jenis = 'tes_paralel'")
    assert.equal(Number(row.n), 20)
  })

  test('generator: jenis tidak ada -> galat (tanpa fallback), di luar tx ditolak', async () => {
    await assert.rejects(lib.db.tx((t) => lib.idgen.generateNumber(t, 'tidak_ada', 2026)))
    await assert.rejects(lib.idgen.generateNumber(lib.db.db, 'member', 2026))
  })

  test('rollback transaksi pemanggil mengembalikan penghitung', async () => {
    await lib.db.run("INSERT INTO number_settings (jenis, pola, penghitung_terakhir) VALUES ('tes_rollback', 'R-[NOMOR]', 5)")
    await assert.rejects(
      lib.db.tx(async (t) => {
        await lib.idgen.generateNumber(t, 'tes_rollback', 2026)
        throw new Error('batal')
      }),
    )
    const [row] = await lib.db.query<{ n: number }>("SELECT penghitung_terakhir AS n FROM number_settings WHERE jenis = 'tes_rollback'")
    assert.equal(Number(row.n), 5)
  })

  const year = new Date(Date.now() + 7 * 3600_000).getUTCFullYear()
  const reg = (email: string, nama = 'Calon  Contoh') => ({
    nama,
    email,
    institusi: 'Universitas Contoh',
    tahun_daftar: year,
    persetujuan_privasi: true,
  })

  test('(b) pendaftaran email sama dua kali = satu baris', async () => {
    const r1 = await lib.regs.submitRegistration(reg('Dobel@Contoh.test'))
    const r2 = await lib.regs.submitRegistration(reg('  dobel@contoh.TEST '))
    assert.deepEqual(r1, { ok: true, duplicate: false })
    assert.deepEqual(r2, { ok: true, duplicate: true })
    // Paralel (balapan) juga tetap satu baris.
    const par = await Promise.all([lib.regs.submitRegistration(reg('balap@contoh.test')), lib.regs.submitRegistration(reg('balap@contoh.test'))])
    assert.ok(par.every((r) => r.ok))
    for (const email of ['dobel@contoh.test', 'balap@contoh.test']) {
      const [m] = await lib.db.query<{ n: number }>('SELECT COUNT(*) AS n FROM members WHERE email = ?', [email])
      const [r] = await lib.db.query<{ n: number }>(
        'SELECT COUNT(*) AS n FROM registrations r JOIN members m ON m.id = r.anggota_id WHERE m.email = ?',
        [email],
      )
      assert.equal(Number(m.n), 1)
      assert.equal(Number(r.n), 1)
    }
    const [m] = await lib.db.query<{ nama: string; status: string; tampil_di_publik: number }>(
      "SELECT nama, status, tampil_di_publik FROM members WHERE email = 'dobel@contoh.test'",
    )
    assert.equal(m.nama, 'Calon Contoh')
    assert.equal(m.status, 'Pending')
    assert.equal(Number(m.tampil_di_publik), 0)
  })

  test('(c) approve dua kali (berurutan dan paralel) tidak menerbitkan ID ganda', async () => {
    await lib.regs.submitRegistration(reg('setuju@contoh.test', 'Disetujui Contoh'))
    await lib.regs.submitRegistration(reg('setuju2@contoh.test', 'Disetujui Contoh Dua'))
    const regId = async (email: string) => {
      const [r] = await lib.db.query<{ id: number }>(
        'SELECT r.id FROM registrations r JOIN members m ON m.id = r.anggota_id WHERE m.email = ?',
        [email],
      )
      return r.id
    }
    const counter = async () =>
      Number((await lib.db.query<{ n: number }>("SELECT penghitung_terakhir AS n FROM number_settings WHERE jenis = 'member'"))[0].n)

    const before1 = await counter()
    const id1 = await regId('setuju@contoh.test')
    const a1 = await lib.regs.verifyRegistration(id1, 'Approved', { adminId })
    const a2 = await lib.regs.verifyRegistration(id1, 'Approved', { adminId })
    assert.equal(a1.ok, true)
    assert.deepEqual(a2, { ok: false, code: 'not_pending' })
    assert.equal(await counter(), before1 + 1)

    const id2 = await regId('setuju2@contoh.test')
    const par = await Promise.all([
      lib.regs.verifyRegistration(id2, 'Approved', { adminId }),
      lib.regs.verifyRegistration(id2, 'Approved', { adminId }),
    ])
    assert.equal(par.filter((r) => r.ok).length, 1)
    assert.equal(await counter(), before1 + 2)

    const rows = await lib.db.query<{ member_id: string | null; status: string; tampil_di_publik: number }>(
      "SELECT member_id, status, tampil_di_publik FROM members WHERE email IN ('setuju@contoh.test', 'setuju2@contoh.test')",
    )
    assert.equal(rows.length, 2)
    assert.equal(new Set(rows.map((r) => r.member_id)).size, 2)
    for (const r of rows) {
      assert.match(String(r.member_id), /^INAPR-\d{4}-\d{3,}$/)
      assert.equal(r.status, 'Active')
      assert.equal(Number(r.tampil_di_publik), 1)
    }
    const [audit] = await lib.db.query<{ n: number }>("SELECT COUNT(*) AS n FROM audit_log WHERE aksi = 'registration.approve'")
    assert.equal(Number(audit.n), 2)
  })

  test('(d) getPublicMemberList tidak pernah memuat email/member_id/nomor lama', async () => {
    await lib.db.run(
      `INSERT INTO members (member_id, nama, email, institusi, tahun_daftar, status, tampil_di_publik, nomor_keanggotaan_lama)
       VALUES ('INAPR-2020-777', 'Anggota Rahasia', 'rahasia@contoh.test', NULL, 2020, 'Active', 1, '99912345678'),
              (NULL, 'Anggota Lama Tanpa Email', NULL, NULL, NULL, 'Active', 1, '99987654321'),
              (NULL, 'Tersembunyi', 'sembunyi@contoh.test', 'X', 2020, 'Active', 0, NULL),
              (NULL, 'Nonaktif', 'nonaktif@contoh.test', 'X', 2020, 'Inactive', 1, NULL)`,
    )
    const res = await lib.members.getPublicMemberList()
    assert.equal(res.ok, true)
    if (!res.ok) return
    assert.ok(res.items.length >= 2)
    for (const item of res.items) assert.deepEqual(Object.keys(item).sort(), ['institusi', 'nama'])
    const json = JSON.stringify(res)
    for (const secret of ['@', 'INAPR-', '99912345678', '99987654321', 'Tersembunyi', 'Nonaktif', 'Calon Contoh']) {
      assert.ok(!json.includes(secret), `bocor: ${secret}`)
    }
    const names = res.items.map((i) => i.nama)
    assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b)))
    assert.ok(res.items.some((i) => i.nama === 'Anggota Lama Tanpa Email' && i.institusi === ''))
  })

  test('pencarian admin: LIKE di-escape', async () => {
    await lib.db.run("INSERT INTO members (nama, status, tampil_di_publik) VALUES ('Diskon 100% Contoh', 'Active', 0), ('Diskon 1000 Contoh', 'Active', 0)")
    const res = await lib.members.listMembers({ q: '100%' })
    assert.equal(res.ok, true)
    if (!res.ok) return
    assert.deepEqual(res.items.map((m) => m.nama), ['Diskon 100% Contoh'])
    assert.ok(res.items.every((m) => !('nomor_keanggotaan_lama' in m)))
  })

  test('pendaftaran kegiatan: tertutup, duplikat', async () => {
    const open = await lib.db.run("INSERT INTO activities (jenis, tema, pendaftaran_dibuka, terbit) VALUES ('Webinar', 'Tes Buka', 1, 1)")
    const closed = await lib.db.run("INSERT INTO activities (jenis, tema, pendaftaran_dibuka, terbit) VALUES ('Webinar', 'Tes Tutup', 0, 1)")
    const p = { nama: 'Peserta Contoh', email: 'peserta@contoh.test', persetujuan_privasi: true }
    assert.deepEqual(await lib.webinar.registerForActivity(open.insertId, p), { ok: true, duplicate: false })
    assert.deepEqual(await lib.webinar.registerForActivity(open.insertId, { ...p, email: 'PESERTA@contoh.test' }), { ok: true, duplicate: true })
    assert.deepEqual(await lib.webinar.registerForActivity(closed.insertId, p), { ok: false, code: 'closed' })
    assert.deepEqual(await lib.webinar.registerForActivity(999999, p), { ok: false, code: 'not_found' })
    assert.deepEqual(await lib.webinar.registerForActivity("1 OR 1=1", p), { ok: false, code: 'not_found' })
    const [n] = await lib.db.query<{ n: number }>('SELECT COUNT(*) AS n FROM activity_participants WHERE kegiatan_id = ?', [open.insertId])
    assert.equal(Number(n.n), 1)
  })

  // ---------- R8: modul konten admin ----------

  test('R8 kegiatan: peserta lewat pendaftaran publik muncul di daftar admin; hapus berpeserta/berinvoice ditolak', async () => {
    const acts = await import('../lib/activities.ts')
    const inv = await import('../lib/invoices.ts')
    const actor = { adminId, ip: null }
    const c = await acts.createActivity({ jenis: 'Webinar', tema: 'R8 Hapus', pendaftaran_dibuka: true, terbit: true }, actor)
    assert.equal(c.ok, true)
    if (!c.ok) return
    const reg = await lib.webinar.registerForActivity(c.id, { nama: '<b>Peserta R8</b>', email: 'r8@contoh.test', persetujuan_privasi: true })
    assert.deepEqual(reg, { ok: true, duplicate: false })
    const list = await lib.webinar.listParticipants(c.id, { q: 'Peserta R8' })
    assert.ok(list.ok && list.items.length === 1 && list.items[0].nama === '<b>Peserta R8</b>')
    const counted = await acts.listActivitiesAdmin({ q: 'R8 Hapus' })
    assert.ok(counted.ok && counted.items[0].jumlah_peserta === 1)
    assert.deepEqual(await acts.deleteActivity(c.id, actor), { ok: false, code: 'conflict', field: 'peserta' })
    if (!list.ok) return
    const invoice = await inv.createInvoice({ peserta_id: list.items[0].id, jumlah: '50000' }, actor)
    assert.equal(invoice.ok, true)
    assert.deepEqual(await acts.deleteActivity(c.id, actor), { ok: false, code: 'conflict', field: 'invoice' })
    assert.deepEqual(await lib.webinar.deleteParticipant(list.items[0].id, actor), { ok: false, code: 'conflict', field: 'invoice' })
    const exp = await lib.webinar.exportParticipants(c.id, {}, actor)
    assert.ok(exp.ok && exp.items.length === 1)
    const kosong = await acts.createActivity({ jenis: 'Kegiatan', tema: 'R8 Kosong' }, actor)
    assert.ok(kosong.ok)
    if (kosong.ok) assert.deepEqual(await acts.deleteActivity(kosong.id, actor), { ok: true })
    const rev = await acts.createActivity({ jenis: 'Kegiatan', tema: 'R8 Terbalik', tanggal: '2026-12-05', tanggal_selesai: '2026-12-01' }, actor)
    assert.deepEqual(rev, { ok: false, code: 'invalid', field: 'tanggal_selesai' })
  })

  test('R8 berita: slug unik otomatis; hanya Terbit yang publik; isi tersimpan sebagai teks', async () => {
    const news = await import('../lib/news.ts')
    const actor = { adminId, ip: null }
    const a = await news.createNews({ judul: 'Berita R8 Uji', tanggal: '2026-12-03', status: 'Terbit', isi: '<script>alert(1)</script>' }, actor)
    const b = await news.createNews({ judul: 'Berita R8 Uji', tanggal: '2026-12-03', status: 'Draft' }, actor)
    assert.ok(a.ok && b.ok)
    if (!a.ok || !b.ok) return
    assert.equal(a.slug, 'berita-r8-uji')
    assert.equal(b.slug, 'berita-r8-uji-2')
    const pub = await news.getPublicNews()
    assert.ok(pub.ok && pub.items.some((n) => n.slug === a.slug) && !pub.items.some((n) => n.slug === b.slug))
    const det = await news.getPublicNewsBySlug(a.slug)
    assert.ok(det.ok && det.item.isi === '<script>alert(1)</script>')
    assert.deepEqual(await news.getPublicNewsBySlug(b.slug), { ok: false, code: 'not_found' })
    assert.deepEqual(await news.updateNews(b.id, { slug: a.slug }, actor), { ok: false, code: 'duplicate' })
  })

  test('R8 invoice: nomor atomik, transisi; Paid kembali hanya superadmin', async () => {
    const inv = await import('../lib/invoices.ts')
    const m = await lib.db.run("INSERT INTO members (nama, status) VALUES ('Anggota Invoice R8', 'Active')")
    const pengurus = { adminId, ip: null, superadmin: false }
    const sup = { adminId, ip: null, superadmin: true }
    const c = await inv.createInvoice({ anggota_id: m.insertId, jumlah: '150000' }, pengurus)
    assert.ok(c.ok && /^INV-\d{4}-\d{3,}$/.test(c.nomor_invoice))
    if (!c.ok) return
    assert.deepEqual(await inv.updateInvoiceStatus(c.id, 'Paid', pengurus), { ok: true, from: 'Pending', to: 'Paid' })
    assert.deepEqual(await inv.updateInvoiceStatus(c.id, 'Pending', pengurus), { ok: false, code: 'conflict' })
    assert.deepEqual(await inv.updateInvoiceStatus(c.id, 'Pending', sup), { ok: true, from: 'Paid', to: 'Pending' })
    const list = await inv.listInvoices({ q: 'Anggota Invoice R8' })
    assert.ok(list.ok && list.items[0].anggota_nama === 'Anggota Invoice R8')
    assert.equal((await inv.createInvoice({ anggota_id: m.insertId, jumlah: '0' }, pengurus)).ok, false)
  })

  test('R8 pengaturan nomor: penghitung tidak bisa turun; perubahan tercatat di audit log', async () => {
    const audit = await import('../lib/audit-log.ts')
    const actor = { adminId, ip: null, superadmin: true }
    const cur = await lib.idgen.getNumberSettings()
    assert.ok(cur.ok)
    if (!cur.ok) return
    const invoice = cur.items.find((i) => i.jenis === 'invoice')
    assert.ok(invoice)
    if (!invoice) return
    assert.deepEqual(await lib.idgen.updateNumberSetting('invoice', { penghitung_terakhir: invoice.penghitung_terakhir + 5 }, actor), { ok: true })
    assert.deepEqual(await lib.idgen.updateNumberSetting('invoice', { penghitung_terakhir: invoice.penghitung_terakhir }, actor), {
      ok: false,
      code: 'invalid',
      field: 'penghitung_terakhir',
    })
    assert.deepEqual(await lib.idgen.updateNumberSetting('invoice', { pola: 'INV-[BULAN]-[NOMOR]' }, actor), { ok: false, code: 'invalid', field: 'pola' })
    const log = await audit.listAuditLog({ aksi: 'number_setting.update', adminId })
    assert.ok(log.ok && log.total >= 1)
  })

  // ---------- R15: antrean email + lupa kata sandi (SMTP TIRUAN lokal) ----------

  describe('R15 email & reset kata sandi', () => {
    type Smtp = Awaited<ReturnType<typeof startFakeSmtp>>
    let smtp: Smtp
    let deadPort = 0
    const logs: string[] = []
    const orig = { log: console.log, info: console.info, warn: console.warn, error: console.error }
    let outbox: typeof import('../lib/email-outbox.ts')
    let flows: typeof import('../lib/admin/flows.ts')
    let reset: typeof import('../lib/auth/password-reset.ts')
    const actor = () => ({ adminId, ip: null, superadmin: true })
    const tasks: Promise<void>[] = []
    const drain = async () => {
      while (tasks.length) await tasks.shift()
    }
    const mailer = () => outbox.createOutboxMailer((t) => void tasks.push(t()))
    const deps = () => ({ verify: lib.regs.verifyRegistration, mailer: mailer(), invalidate: () => {} })
    const useSmtp = (port: number) => {
      process.env.SMTP_HOST = '127.0.0.1'
      process.env.SMTP_PORT = String(port)
      process.env.SMTP_SECURE = 'false'
      process.env.MAIL_FROM = 'INAPR Uji <noreply@contoh.test>'
    }
    const regIdOf = async (email: string) =>
      Number(
        (await lib.db.query<{ id: number }>('SELECT r.id FROM registrations r JOIN members m ON m.id = r.anggota_id WHERE m.email = ?', [email]))[0]
          .id,
      )
    const outboxOf = async (email: string) =>
      lib.db.query<{ id: number; status: string; percobaan: number; galat: string | null; jenis: string }>(
        'SELECT id, status, percobaan, galat, jenis FROM email_outbox WHERE penerima = ? ORDER BY id',
        [email],
      )

    before(async () => {
      smtp = await startFakeSmtp()
      const dead = await startFakeSmtp()
      deadPort = dead.port
      await dead.close()
      useSmtp(smtp.port)
      process.env.APP_ORIGIN = 'http://localhost:3999'
      outbox = await import('../lib/email-outbox.ts')
      flows = await import('../lib/admin/flows.ts')
      reset = await import('../lib/auth/password-reset.ts')
      const grab = (...a: unknown[]) => logs.push(a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '))
      console.log = console.info = console.warn = console.error = grab
    })
    after(async () => {
      Object.assign(console, orig)
      await smtp?.close()
      for (const k of ['SMTP_HOST', 'SMTP_PORT', 'SMTP_SECURE', 'MAIL_FROM']) delete process.env[k]
    })

    test('setujui -> email antrean terkirim dengan Member ID', async () => {
      await lib.regs.submitRegistration(reg('email-setuju@contoh.test', 'Penerima Setuju'))
      const st = await flows.approveRegistrationFlow(deps(), actor(), { id: String(await regIdOf('email-setuju@contoh.test')) })
      assert.equal(st.status, 'ok')
      await drain()
      const memberId = st.data?.member_id ?? ''
      assert.match(memberId, /^INAPR-/)
      const got = await smtp.waitFor((m: { rcptTo: string[] }) => m.rcptTo.includes('email-setuju@contoh.test'))
      assert.ok(got && got.text.includes(memberId) && got.text.includes('Penerima Setuju'))
      const rows = await outboxOf('email-setuju@contoh.test')
      assert.equal(rows.length, 1)
      assert.equal(rows[0].status, 'sent')
      assert.equal(rows[0].jenis, 'member_approved')
    })

    test('tolak -> email memuat alasan', async () => {
      await lib.regs.submitRegistration(reg('email-tolak@contoh.test', 'Penerima Tolak'))
      const st = await flows.rejectRegistrationFlow(deps(), actor(), {
        id: String(await regIdOf('email-tolak@contoh.test')),
        alasan: 'Bukti bayar <tidak> terbaca',
      })
      assert.equal(st.status, 'ok')
      await drain()
      const got = await smtp.waitFor((m: { rcptTo: string[] }) => m.rcptTo.includes('email-tolak@contoh.test'))
      assert.ok(got && got.text.includes('Bukti bayar <tidak> terbaca'))
      assert.ok(got.raw.includes('&lt;tidak&gt;') || got.text.includes('&lt;tidak&gt;'), 'HTML ter-escape')
      assert.equal((await outboxOf('email-tolak@contoh.test'))[0].status, 'sent')
    })

    test('SMTP mati -> aksi admin tetap sukses, antrean failed; flush setelah hidup -> sent', async () => {
      await lib.regs.submitRegistration(reg('email-mati@contoh.test', 'Penerima Mati'))
      useSmtp(deadPort)
      const st = await flows.approveRegistrationFlow(deps(), actor(), { id: String(await regIdOf('email-mati@contoh.test')) })
      assert.equal(st.status, 'ok', 'aksi admin tidak gagal karena email')
      await drain()
      let rows = await outboxOf('email-mati@contoh.test')
      assert.equal(rows[0].status, 'failed')
      assert.equal(rows[0].percobaan, 1)
      assert.match(String(rows[0].galat), /^[A-Z][A-Z0-9_]+( \d{3})?$/)
      useSmtp(smtp.port)
      const report = await outbox.flushOutbox()
      assert.ok(report.smtp && report.terkirim >= 1 && report.gagal === 0)
      rows = await outboxOf('email-mati@contoh.test')
      assert.equal(rows[0].status, 'sent')
      assert.ok(await smtp.waitFor((m: { rcptTo: string[] }) => m.rcptTo.includes('email-mati@contoh.test')))
      // Flush kedua: tidak mengirim ulang yang sudah sent.
      const n = smtp.messages.length
      await outbox.flushOutbox()
      assert.equal(smtp.messages.length, n)
    })

    test('kirim ulang manual (superadmin): failed -> sent + audit; sent ditolak', async () => {
      await lib.regs.submitRegistration(reg('email-ulang@contoh.test', 'Penerima Ulang'))
      useSmtp(deadPort)
      await flows.approveRegistrationFlow(deps(), actor(), { id: String(await regIdOf('email-ulang@contoh.test')) })
      await drain()
      const [row] = await outboxOf('email-ulang@contoh.test')
      assert.equal(row.status, 'failed')
      assert.equal((await outbox.resendOutboxEmail(row.id, actor())).ok, true, 'gagal lagi tetap ok:true (status failed)')
      useSmtp(smtp.port)
      assert.deepEqual(await outbox.resendOutboxEmail(row.id, actor()), { ok: true, status: 'sent', galat: null })
      assert.deepEqual(await outbox.resendOutboxEmail(row.id, actor()), { ok: false, code: 'already_sent' })
      assert.deepEqual(await outbox.resendOutboxEmail(999999, actor()), { ok: false, code: 'not_found' })
      const audit = await lib.db.query<{ detail: string }>("SELECT detail FROM audit_log WHERE aksi = 'email.resend' AND entitas_id = ?", [String(row.id)])
      assert.equal(audit.length, 2)
      assert.ok(audit.every((a) => !a.detail.includes('@')))
      const list = await outbox.listOutbox({ status: 'sent' })
      assert.ok(list.ok && list.items.length >= 1)
      if (list.ok) {
        const json = JSON.stringify(list.items)
        assert.ok(!json.includes('email-ulang@contoh.test') && json.includes('em***@contoh.test'), 'penerima disamarkan')
        assert.ok(list.items.every((i) => !('isi' in i) && !('isi_html' in i)), 'tanpa isi')
      }
    })

    test('header-injection lewat nama (langsung di DB) tidak menambah penerima/header', async () => {
      const m = await lib.db.run(
        "INSERT INTO members (nama, email, institusi, tahun_daftar, status) VALUES (?, 'email-inject@contoh.test', 'X', ?, 'Pending')",
        ['Jahat\r\nBcc: korban@contoh.test\r\nSubject: palsu', year],
      )
      const r = await lib.db.run("INSERT INTO registrations (anggota_id, status, persetujuan_privasi_at) VALUES (?, 'Pending', UTC_TIMESTAMP())", [m.insertId])
      await flows.rejectRegistrationFlow(deps(), actor(), { id: String(r.insertId), alasan: 'x\r\nBcc: korban2@contoh.test' })
      await drain()
      const got = await smtp.waitFor((x: { rcptTo: string[] }) => x.rcptTo.includes('email-inject@contoh.test'))
      assert.ok(got)
      assert.deepEqual(got.rcptTo, ['email-inject@contoh.test'])
      assert.equal(got.headers.bcc, undefined)
      assert.equal(got.headers.subject.length, 1)
      assert.ok(!smtp.messages.some((x: { rcptTo: string[] }) => x.rcptTo.some((a) => a.startsWith('korban'))))
    })

    test('tanpa SMTP_HOST -> NOOP: tidak ada baris antrean', async () => {
      delete process.env.SMTP_HOST
      await lib.regs.submitRegistration(reg('email-noop@contoh.test', 'Penerima Noop'))
      const st = await flows.approveRegistrationFlow(deps(), actor(), { id: String(await regIdOf('email-noop@contoh.test')) })
      assert.equal(st.status, 'ok')
      assert.equal((await outboxOf('email-noop@contoh.test')).length, 0)
      assert.ok(logs.some((l) => l.includes('email dilewati')))
      useSmtp(smtp.port)
    })

    test('retensi: sent > 30 hari dihapus', async () => {
      await lib.db.run(
        "INSERT INTO email_outbox (jenis, penerima, subjek, isi, status, sent_at) VALUES ('member_approved', 'lama@contoh.test', 's', 'i', 'sent', DATE_SUB(UTC_TIMESTAMP(), INTERVAL 31 DAY)), ('member_approved', 'baru@contoh.test', 's', 'i', 'sent', DATE_SUB(UTC_TIMESTAMP(), INTERVAL 29 DAY))",
      )
      assert.ok((await outbox.purgeSentEmails()) >= 1)
      assert.equal((await outboxOf('lama@contoh.test')).length, 0)
      assert.equal((await outboxOf('baru@contoh.test')).length, 1)
    })

    test('reset kata sandi: token benar/salah/kedaluwarsa/dipakai-ulang, sesi dicabut', async () => {
      const tokenFrom = async (since: number) => {
        const got = await smtp.waitFor(
          (x: { rcptTo: string[]; text: string }) => smtp.messages.indexOf(x as never) >= since && x.rcptTo.includes('admin@contoh.test'),
        )
        return /\/admin\/atur-ulang\/([A-Za-z0-9_-]{43})/.exec(got?.text ?? '')?.[1] ?? ''
      }
      // Email tak dikenal: tanpa tautan/email.
      const n0 = smtp.messages.length
      assert.equal((await reset.requestPasswordReset('tidak-ada@contoh.test', { ip: null })).deliver, null)
      await lib.db.run("UPDATE admins SET aktif = 0 WHERE id = ?", [adminId])
      assert.equal((await reset.requestPasswordReset('admin@contoh.test', { ip: null })).deliver, null, 'akun nonaktif: tanpa tautan')
      await lib.db.run("UPDATE admins SET aktif = 1 WHERE id = ?", [adminId])
      assert.equal(smtp.messages.length, n0)

      const r1 = await reset.requestPasswordReset('admin@contoh.test', { ip: '203.0.113.9' })
      assert.ok(r1.deliver)
      await r1.deliver?.()
      const t1 = await tokenFrom(n0)
      assert.equal(t1.length, 43)
      assert.ok(await smtp.waitFor((x: { text: string }) => x.text.includes('http://localhost:3999/admin/atur-ulang/')))
      const [stored] = await lib.db.query<{ token_hash: string }>('SELECT token_hash FROM admin_password_resets WHERE admin_id = ?', [adminId])
      assert.equal(stored.token_hash, reset.hashResetToken(t1))
      assert.notEqual(stored.token_hash, t1, 'hanya hash yang disimpan')

      assert.equal(await reset.isResetTokenValid(t1), true)
      assert.equal(await reset.isResetTokenValid('x'.repeat(43)), false)
      assert.deepEqual(await reset.completePasswordReset('x'.repeat(43), 'Kuda-Biru-Lompat-77', 'Kuda-Biru-Lompat-77', { ip: null }), {
        ok: false,
        code: 'invalid_token',
      })
      const weak = await reset.completePasswordReset(t1, 'password123', 'password123', { ip: null })
      assert.equal(weak.ok, false)
      assert.equal(await reset.isResetTokenValid(t1), true, 'kata sandi lemah tidak memakai token')
      const mism = await reset.completePasswordReset(t1, 'Kuda-Biru-Lompat-77', 'beda', { ip: null })
      assert.ok(!mism.ok && mism.code === 'invalid' && mism.field === 'konfirmasi')

      await lib.db.run(
        "INSERT INTO admin_sessions (admin_id, token_hash, kedaluwarsa, dibuat) VALUES (?, REPEAT('a', 64), DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 HOUR), UTC_TIMESTAMP()), (?, REPEAT('b', 64), DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 HOUR), UTC_TIMESTAMP())",
        [adminId, adminId],
      )
      await lib.db.run('UPDATE admins SET gagal_login = 3, terkunci_sampai = DATE_ADD(UTC_TIMESTAMP(), INTERVAL 10 MINUTE) WHERE id = ?', [adminId])
      // Dua penyelesaian bersamaan dengan token sama: tepat satu berhasil.
      const both = await Promise.all([
        reset.completePasswordReset(t1, 'Kuda-Biru-Lompat-77', 'Kuda-Biru-Lompat-77', { ip: null }),
        reset.completePasswordReset(t1, 'Kuda-Biru-Lompat-77', 'Kuda-Biru-Lompat-77', { ip: null }),
      ])
      assert.equal(both.filter((r) => r.ok).length, 1)
      const done = both.find((r) => r.ok)
      assert.ok(done && done.ok && done.sesiDicabut === 2)
      const [sess] = await lib.db.query<{ n: number }>('SELECT COUNT(*) AS n FROM admin_sessions WHERE admin_id = ?', [adminId])
      assert.equal(Number(sess.n), 0, 'semua sesi dicabut')
      const [adm] = await lib.db.query<{ kata_sandi_hash: string; gagal_login: number; terkunci_sampai: Date | null }>(
        'SELECT kata_sandi_hash, gagal_login, terkunci_sampai FROM admins WHERE id = ?',
        [adminId],
      )
      const pw = await import('../lib/auth/password.ts')
      assert.ok(await pw.verifyPassword('Kuda-Biru-Lompat-77', adm.kata_sandi_hash))
      assert.equal(Number(adm.gagal_login), 0)
      assert.equal(adm.terkunci_sampai, null)
      assert.deepEqual(await reset.completePasswordReset(t1, 'Kuda-Biru-Lompat-78', 'Kuda-Biru-Lompat-78', { ip: null }), {
        ok: false,
        code: 'invalid_token',
      })
      const audit = await lib.db.query<{ detail: string }>("SELECT detail FROM audit_log WHERE aksi LIKE 'password_reset%' ORDER BY id")
      assert.ok(audit.length >= 4)
      assert.ok(audit.every((a) => !a.detail.includes('@') && !a.detail.includes(t1)))

      // Kedaluwarsa (> 30 menit).
      const n1 = smtp.messages.length
      const r2 = await reset.requestPasswordReset('admin@contoh.test', { ip: null })
      await r2.deliver?.()
      const t2 = await tokenFrom(n1)
      assert.notEqual(t2, t1)
      await lib.db.run('UPDATE admin_password_resets SET kedaluwarsa = DATE_SUB(UTC_TIMESTAMP(), INTERVAL 1 MINUTE) WHERE token_hash = ?', [
        reset.hashResetToken(t2),
      ])
      assert.equal(await reset.isResetTokenValid(t2), false)
      assert.deepEqual(await reset.completePasswordReset(t2, 'Kuda-Biru-Lompat-79', 'Kuda-Biru-Lompat-79', { ip: null }), {
        ok: false,
        code: 'invalid_token',
      })
      // Permintaan baru membatalkan token lama yang belum dipakai.
      const n2 = smtp.messages.length
      await (await reset.requestPasswordReset('admin@contoh.test', { ip: null })).deliver?.()
      const t3 = await tokenFrom(n2)
      await (await reset.requestPasswordReset('admin@contoh.test', { ip: null })).deliver?.()
      assert.equal(await reset.isResetTokenValid(t3), false, 'token lama batal setelah permintaan baru')
    })

    test('log selama R15 tidak memuat alamat email maupun token', () => {
      const all = logs.join('\n')
      assert.ok(!/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/.test(all), 'tidak ada alamat email di log')
      assert.ok(!/atur-ulang\/[A-Za-z0-9_-]{43}/.test(all), 'tidak ada token di log')
    })
  })

  describe('R16 unggah bukti bayar', () => {
    let up: typeof import('../lib/uploads.ts')
    let routes: typeof import('../lib/upload-routes.ts')
    let dir = ''
    const logs: string[] = []
    const orig = { log: console.log, info: console.info, warn: console.warn, error: console.error }
    const actor = () => ({ adminId, ip: '127.0.0.1' })
    const ORIGIN = 'http://localhost:3999'
    let ipSeq = 0
    const postFile = (data: Buffer, opts: { filename?: string; contentType?: string; origin?: string | null } = {}) => {
      const form = fx.fileForm(data, { filename: opts.filename ?? 'bukti.png', contentType: opts.contentType ?? 'image/png' })
      const headers: Record<string, string> = { 'content-type': form.contentType, 'x-forwarded-for': `10.16.0.${++ipSeq}` }
      if (opts.origin !== null) headers.origin = opts.origin ?? ORIGIN
      return routes.postUpload(new Request(`${ORIGIN}/api/public/uploads`, { method: 'POST', headers, body: form.body }))
    }
    const uploadOk = async (data: Buffer = fx.makePng(), filename?: string) => {
      const res = await postFile(data, { filename })
      assert.equal(res.status, 200)
      const body = (await res.json()) as { ok: boolean; id: string }
      assert.equal(body.ok, true)
      assert.match(body.id, /^[0-9a-f]{32}$/)
      return body.id
    }
    const row = async (id: string) =>
      (await lib.db.query<{ id: string; path: string; mime: string; ukuran: number; sha256: string; status: string; registration_id: number | null }>(
        'SELECT id, path, mime, ukuran, sha256, status, registration_id FROM uploads WHERE id = ?',
        [id],
      ))[0]
    const regIdOf = async (email: string) =>
      Number(
        (await lib.db.query<{ id: number }>('SELECT r.id FROM registrations r JOIN members m ON m.id = r.anggota_id WHERE m.email = ?', [email]))[0]
          ?.id ?? 0,
      )

    before(async () => {
      dir = await mkdtemp(path.join(os.tmpdir(), 'inapr-upl-test-'))
      process.env.UPLOAD_DIR = dir
      process.env.APP_ORIGIN = ORIGIN
      up = await import('../lib/uploads.ts')
      routes = await import('../lib/upload-routes.ts')
      const grab = (...a: unknown[]) => logs.push(a.map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join(' '))
      console.log = console.info = console.warn = console.error = grab
    })
    after(async () => {
      Object.assign(console, orig)
      delete process.env.UPLOAD_DIR
      delete process.env.UPLOAD_MAX_TEMP_FILES
      if (dir) await rm(dir, { recursive: true, force: true })
    })

    test('unggah PNG/JPEG/PDF sah -> temp, nama acak di UPLOAD_DIR, mime & sha256 dari server', async () => {
      for (const [data, mime, ext] of [
        [fx.makePng(), 'image/png', 'png'],
        [fx.makeJpeg(), 'image/jpeg', 'jpg'],
        [fx.makePdf(), 'application/pdf', 'pdf'],
      ] as const) {
        const id = await uploadOk(data, '../../nama-asli-rahasia.exe')
        const r = await row(id)
        assert.equal(r.status, 'temp')
        assert.equal(r.mime, mime)
        assert.equal(Number(r.ukuran), data.length)
        assert.equal(r.sha256, createHash('sha256').update(data).digest('hex'))
        assert.equal(r.path, `${id.slice(0, 2)}/${id}.${ext}`)
        assert.ok((await readFile(path.join(dir, ...r.path.split('/')))).equals(data))
      }
      const names = (await readdir(dir, { recursive: true })).map(String)
      assert.ok(!names.some((n) => /nama-asli|\.exe|\.part/.test(n)), 'nama asli tidak dipakai')
    })

    test('ditolak: asal salah/tanpa asal 403, jenis palsu 415, polyglot 415, banyak berkas 400, > 2 MB 413', async () => {
      assert.equal((await postFile(fx.makePng(), { origin: 'https://evil.example' })).status, 403)
      assert.equal((await postFile(fx.makePng(), { origin: null })).status, 403)
      assert.equal((await postFile(fx.HTML_DOC, { filename: 'x.png' })).status, 415)
      assert.equal((await postFile(fx.EXE_STUB, { filename: 'x.png', contentType: 'image/png' })).status, 415)
      assert.equal((await postFile(fx.PNG_HTML_POLYGLOT)).status, 415)
      assert.equal((await postFile(fx.PNG_WITH_SCRIPT)).status, 415)
      const two = fx.buildMultipart([
        { name: 'berkas', filename: 'a.png', data: fx.makePng() },
        { name: 'berkas', filename: 'b.png', data: fx.makePng() },
      ])
      const r2 = await routes.postUpload(
        new Request(`${ORIGIN}/api/public/uploads`, {
          method: 'POST',
          headers: { 'content-type': two.contentType, origin: ORIGIN, 'x-forwarded-for': '10.16.1.1' },
          body: two.body,
        }),
      )
      assert.equal(r2.status, 400)
      assert.equal((await postFile(fx.makeBigPng(2 * 1024 * 1024 + 50))).status, 413)
      const json = await routes.postUpload(
        new Request(`${ORIGIN}/api/public/uploads`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', origin: ORIGIN, 'x-forwarded-for': '10.16.1.2' },
          body: '{}',
        }),
      )
      assert.equal(json.status, 415)
      assert.equal(json.headers.get('set-cookie'), null)
      assert.equal(json.headers.get('access-control-allow-origin'), null)
    })

    test('rate limit per IP: unggahan ke-3 dalam semenit -> 429', async () => {
      const send = () => {
        const form = fx.fileForm(fx.makePng())
        return routes.postUpload(
          new Request(`${ORIGIN}/api/public/uploads`, {
            method: 'POST',
            headers: { 'content-type': form.contentType, origin: ORIGIN, 'x-forwarded-for': '10.16.9.9' },
            body: form.body,
          }),
        )
      }
      assert.equal((await send()).status, 200)
      assert.equal((await send()).status, 200)
      const third = await send()
      assert.equal(third.status, 429)
      assert.ok(Number(third.headers.get('retry-after')) > 0)
    })

    test('tautan ke pendaftaran: sekali pakai, id asing/kedaluwarsa ditolak, email duplikat tidak menautkan', async () => {
      const id = await uploadOk()
      const r1 = await lib.regs.submitRegistration({ ...reg('bukti1@contoh.test'), bukti_bayar_id: id })
      assert.deepEqual(r1, { ok: true, duplicate: false })
      const linked = await row(id)
      assert.equal(linked.status, 'linked')
      assert.equal(Number(linked.registration_id), await regIdOf('bukti1@contoh.test'))

      // Dipakai ulang / acak -> invalid_upload, TIDAK ada pendaftaran baru.
      assert.deepEqual(await lib.regs.submitRegistration({ ...reg('bukti2@contoh.test'), bukti_bayar_id: id }), { ok: false, code: 'invalid_upload' })
      assert.deepEqual(await lib.regs.submitRegistration({ ...reg('bukti2@contoh.test'), bukti_bayar_id: 'f'.repeat(32) }), {
        ok: false,
        code: 'invalid_upload',
      })
      assert.equal(await regIdOf('bukti2@contoh.test'), 0)
      // Email lama + id asing -> jawaban SAMA dengan email baru + id asing (tidak membocorkan email terdaftar).
      assert.deepEqual(await lib.regs.submitRegistration({ ...reg('bukti1@contoh.test'), bukti_bayar_id: 'e'.repeat(32) }), {
        ok: false,
        code: 'invalid_upload',
      })

      // Kedaluwarsa (> 24 jam).
      const old = await uploadOk()
      await lib.db.run('UPDATE uploads SET created_at = UTC_TIMESTAMP() - INTERVAL 25 HOUR WHERE id = ?', [old])
      assert.deepEqual(await lib.regs.submitRegistration({ ...reg('bukti3@contoh.test'), bukti_bayar_id: old }), { ok: false, code: 'invalid_upload' })

      // Email duplikat: sukses generik, unggahan tidak ditautkan dan tidak bisa dipakai lagi.
      const dup = await uploadOk()
      assert.deepEqual(await lib.regs.submitRegistration({ ...reg('bukti1@contoh.test'), bukti_bayar_id: dup }), { ok: true, duplicate: true })
      assert.equal(await row(dup), undefined)
      assert.deepEqual(await lib.regs.submitRegistration({ ...reg('bukti4@contoh.test'), bukti_bayar_id: dup }), { ok: false, code: 'invalid_upload' })

      // Tanpa bukti_bayar_id: perilaku lama (URL) tetap jalan.
      assert.deepEqual(await lib.regs.submitRegistration({ ...reg('bukti5@contoh.test'), bukti_bayar: 'https://example.org/bukti' }), {
        ok: true,
        duplicate: false,
      })
    })

    test('admin membaca berkas tertaut -> isi sama + audit upload.view/download; temp & berkas diubah -> not_found', async () => {
      const data = fx.makePng({ rgb: [1, 2, 3] })
      const id = await uploadOk(data)
      await lib.regs.submitRegistration({ ...reg('bukti-baca@contoh.test'), bukti_bayar_id: id })
      const regId = await regIdOf('bukti-baca@contoh.test')
      const r = await up.readUploadForAdmin(id, actor())
      assert.ok(r.ok)
      if (r.ok) {
        assert.ok(r.data.equals(data))
        assert.equal(r.mime, 'image/png')
        assert.equal(r.registrationId, regId)
      }
      await up.readUploadForAdmin(id, actor(), { download: true })
      const audit = await lib.db.query<{ aksi: string; entitas_id: string; detail: string | null; admin_id: number }>(
        "SELECT aksi, entitas_id, detail, admin_id FROM audit_log WHERE entitas = 'uploads' AND entitas_id = ? ORDER BY id",
        [id],
      )
      assert.deepEqual(
        audit.map((a) => [a.aksi, a.entitas_id, a.detail, Number(a.admin_id)]),
        [
          ['upload.view', id, `pendaftaran ${regId}`, adminId],
          ['upload.download', id, `pendaftaran ${regId}`, adminId],
        ],
      )
      const list = await up.listUploadsForRegistration(regId)
      assert.ok(list.ok && list.items.length === 1 && list.items[0].id === id)

      const temp = await uploadOk()
      assert.deepEqual(await up.readUploadForAdmin(temp, actor()), { ok: false, code: 'not_found' })
      assert.deepEqual(await up.readUploadForAdmin('0'.repeat(32), actor()), { ok: false, code: 'not_found' })
      assert.deepEqual(await up.readUploadForAdmin('../../etc/passwd', actor()), { ok: false, code: 'not_found' })

      // Berkas di disk diganti (ukuran sama, isi beda) -> tidak disajikan.
      const rr = await row(id)
      const abs = path.join(dir, ...rr.path.split('/'))
      const tampered = Buffer.from(data)
      tampered[tampered.length - 20] ^= 0xff
      await writeFile(abs, tampered)
      assert.deepEqual(await up.readUploadForAdmin(id, actor()), { ok: false, code: 'not_found' })
    })

    test('purge: temp > 24 jam dihapus; berkas yatim (pendaftaran dihapus) dihapus; retensi opsional', async () => {
      const stale = await uploadOk()
      const fresh = await uploadOk()
      await lib.db.run('UPDATE uploads SET created_at = UTC_TIMESTAMP() - INTERVAL 25 HOUR WHERE id = ?', [stale])
      const staleRow = await row(stale)

      const gone = await uploadOk()
      await lib.regs.submitRegistration({ ...reg('bukti-hapus@contoh.test'), bukti_bayar_id: gone })
      const goneRow = await row(gone)
      await lib.db.run('DELETE FROM members WHERE email = ?', ['bukti-hapus@contoh.test']) // CASCADE: registrations -> uploads
      assert.equal(await row(gone), undefined)

      const kept = await uploadOk()
      await lib.regs.submitRegistration({ ...reg('bukti-retensi@contoh.test'), bukti_bayar_id: kept })
      const keptRow = await row(kept)
      const r = await up.purgeUploads({ orphanMinAgeMs: 0, retentionDays: null })
      assert.ok(r.tempDihapus >= 1)
      assert.ok(r.yatimDihapus >= 1)
      assert.equal(await row(stale), undefined)
      assert.ok(await row(fresh))
      assert.equal(existsSync(path.join(dir, ...staleRow.path.split('/'))), false)
      assert.equal(existsSync(path.join(dir, ...goneRow.path.split('/'))), false)
      assert.equal(existsSync(path.join(dir, ...keptRow.path.split('/'))), true)

      // Retensi: hanya pendaftaran yang sudah diputuskan dan lebih tua dari N hari.
      const regId = await regIdOf('bukti-retensi@contoh.test')
      const r1 = await up.purgeUploads({ orphanMinAgeMs: 0, retentionDays: 1 })
      assert.equal(r1.retensiDihapus, 0, 'masih Pending -> tidak dihapus')
      await lib.db.run("UPDATE registrations SET status = 'Rejected', alasan_penolakan = 'uji', updated_at = UTC_TIMESTAMP() - INTERVAL 3 DAY WHERE id = ?", [regId])
      const r2 = await up.purgeUploads({ orphanMinAgeMs: 0, retentionDays: 1 })
      assert.equal(r2.retensiDihapus, 1)
      assert.equal(await row(kept), undefined)
      assert.equal(existsSync(path.join(dir, ...keptRow.path.split('/'))), false)
      const [a] = await lib.db.query<{ n: number }>("SELECT COUNT(*) AS n FROM audit_log WHERE aksi = 'upload.retensi'")
      assert.equal(Number(a.n), 1)
    })

    test('kuota unggahan tak tertaut penuh -> 503; tanpa UPLOAD_DIR -> 503 tanpa menyimpan', async () => {
      process.env.UPLOAD_MAX_TEMP_FILES = '1'
      await uploadOk().catch(() => {}) // pastikan ada >= 1 temp
      const full = await postFile(fx.makePng())
      assert.equal(full.status, 503)
      delete process.env.UPLOAD_MAX_TEMP_FILES
      const saved = process.env.UPLOAD_DIR
      delete process.env.UPLOAD_DIR
      const [before] = await lib.db.query<{ n: number }>('SELECT COUNT(*) AS n FROM uploads')
      const off = await postFile(fx.makePng())
      assert.equal(off.status, 503)
      assert.deepEqual(await off.json(), { ok: false, error: 'unggah berkas belum tersedia' })
      const [afterN] = await lib.db.query<{ n: number }>('SELECT COUNT(*) AS n FROM uploads')
      assert.equal(Number(afterN.n), Number(before.n))
      process.env.UPLOAD_DIR = saved
    })

    test('log R16 tanpa nama berkas asli, alamat email, atau path UPLOAD_DIR', () => {
      const all = logs.join('\n')
      assert.ok(!all.includes('nama-asli-rahasia'), 'nama berkas asli tidak dicatat')
      assert.ok(!/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}/.test(all), 'tidak ada alamat email')
      assert.ok(!all.includes(dir), 'path UPLOAD_DIR tidak dicatat')
      assert.ok(all.includes('[api] uploads tolak:'), 'alasan tolakan tercatat')
    })
  })
})

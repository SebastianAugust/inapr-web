// Tes integrasi terhadap MySQL/MariaDB LOKAL. Jalankan: npm run test:db
// - Membaca DB_* dari env (.env.local / .env). Bila server tidak bisa dihubungi, seluruh suite DI-SKIP
//   dengan alasan "TIDAK DIJALANKAN" (bukan lulus).
// - Memakai database terpisah DB_TEST_NAME (default `${DB_NAME}_test`, wajib berakhiran _test) yang dibuat,
//   dimigrasi, lalu DIHAPUS di akhir. Database utama tidak disentuh.
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import net from 'node:net'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { connect, dbConfigFromEnv, runMigrations } from '../scripts/migrate.mjs'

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
})

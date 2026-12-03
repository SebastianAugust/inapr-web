// Tes unit modul konten panel admin R8 tanpa MySQL/Next: validasi tiap formulir (batas panjang, URL javascript:,
// tanggal terbalik), alur aksi (invalidasi tag publik, hapus kegiatan berpeserta ditolak, slug duplikat, transisi invoice,
// penghitung nomor hanya naik), otorisasi per halaman/aksi, CSV peserta aman, XSS di berita/kegiatan tampil sebagai teks.
// Perilaku yang sama terhadap MySQL sungguhan: tests/db.integration.test.ts (R8) + scripts/test-admin.mjs +
// scripts/e2e-admin-content.mjs (TIDAK DIJALANKAN tanpa DB).
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { failMessage } from '../lib/admin/action-core.ts'
import {
  ACTIVITY_SPEC,
  ARCHIVE_SPEC,
  attendanceFlow,
  createInvoiceFlow,
  deleteEntityFlow,
  deleteParticipantFlow,
  INVOICE_TRANSITION_DENIED,
  invoiceStatusFlow,
  NEWS_SPEC,
  numberSettingFlow,
  PUBLICATION_SPEC,
  saveEntityFlow,
  type ActivityValues,
  type EntityDeps,
  type InvoiceDeps,
  type NewsValues,
  type NumberSettingDeps,
} from '../lib/admin/content-flows.ts'
import {
  activityCreateSchema,
  activityUpdateSchema,
  archiveCreateSchema,
  attendanceSchema,
  invoiceCreateSchema,
  newsCreateSchema,
  numberSettingSchema,
  publicationCreateSchema,
} from '../lib/admin/content-schemas.ts'
import { PARTICIPANT_CSV_HEADER, toCsv } from '../lib/admin/csv.ts'
import { formatRupiah, toParagraphs } from '../lib/admin/format.ts'
import { ADMIN_NAV, navFor, requiredRoleFor } from '../lib/admin/nav.ts'
import { parseDateParam, parseIdParam } from '../lib/admin/schemas.ts'
import { PUBLIC_TAGS } from '../lib/public-tags.ts'
import { canTransitionInvoice, type InvoiceStatus } from '../lib/rules.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const PANEL = path.join(ROOT, 'app', 'admin', '(panel)')
const actor = { adminId: 2, ip: '127.0.0.1', superadmin: false }
const superActor = { adminId: 1, ip: '127.0.0.1', superadmin: true }

const validActivity = { jenis: 'Webinar', tema: 'Pengenalan Pola', tanggal: '2026-12-01', tanggal_selesai: '2026-12-02' }

function walk(dir: string): string[] {
  const out: string[] = []
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name)
    if (statSync(p).isDirectory()) out.push(...walk(p))
    else out.push(p)
  }
  return out
}

// ---------- akses ----------

describe('akses modul R8', () => {
  test('semua menu R8 siap; pengaturan nomor & audit log hanya superadmin', () => {
    assert.ok(ADMIN_NAV.every((i) => i.ready))
    assert.equal(requiredRoleFor('/admin/pengaturan-nomor'), 'superadmin')
    assert.equal(requiredRoleFor('/admin/audit-log'), 'superadmin')
    for (const p of ['/admin/kegiatan/3', '/admin/peserta/3', '/admin/arsip-webinar/baru', '/admin/berita/1', '/admin/publikasi', '/admin/invoice/9']) {
      assert.equal(requiredRoleFor(p), 'pengurus', p)
    }
    const pengurus = navFor('pengurus').map((i) => i.href)
    assert.ok(!pengurus.includes('/admin/pengaturan-nomor') && !pengurus.includes('/admin/audit-log'))
  })
  test('halaman R8 ada di path final dan memanggil DAL (tanpa sesi -> login, peran salah -> /admin)', () => {
    const expected = [
      'kegiatan/page.tsx',
      'kegiatan/baru/page.tsx',
      'kegiatan/[id]/page.tsx',
      'peserta/page.tsx',
      'peserta/[id]/page.tsx',
      'arsip-webinar/page.tsx',
      'arsip-webinar/baru/page.tsx',
      'arsip-webinar/[id]/page.tsx',
      'berita/page.tsx',
      'berita/baru/page.tsx',
      'berita/[id]/page.tsx',
      'publikasi/page.tsx',
      'publikasi/baru/page.tsx',
      'publikasi/[id]/page.tsx',
      'invoice/page.tsx',
      'invoice/baru/page.tsx',
      'invoice/[id]/page.tsx',
      'pengaturan-nomor/page.tsx',
      'audit-log/page.tsx',
    ]
    for (const rel of expected) {
      const file = path.join(PANEL, ...rel.split('/'))
      assert.ok(existsSync(file), rel)
      const src = readFileSync(file, 'utf8')
      assert.ok(!/segera tersedia|ComingSoon/.test(src), `${rel} bukan lagi halaman "segera"`)
      if (rel.startsWith('pengaturan-nomor') || rel.startsWith('audit-log')) assert.match(src, /requireRole\('superadmin'\)/, rel)
      else assert.match(src, /require(Admin|Role)\(/, rel)
    }
  })
  test('aksi pengaturan nomor hanya superadmin; audit log tanpa aksi (baca-saja)', () => {
    const src = readFileSync(path.join(PANEL, 'pengaturan-nomor', 'actions.ts'), 'utf8')
    const calls = [...src.matchAll(/authorizeAction\(([^)]*)\)/g)].map((m) => m[1])
    assert.ok(calls.length > 0 && calls.every((c) => c === "'superadmin'"))
    assert.equal(existsSync(path.join(PANEL, 'audit-log', 'actions.ts')), false)
    const lib = readFileSync(path.join(ROOT, 'lib', 'audit-log.ts'), 'utf8')
    assert.ok(!/\b(INSERT|UPDATE|DELETE)\b/.test(lib), 'lib/audit-log.ts hanya SELECT')
  })
  test('setiap aksi R8 diawali authorizeAction dan menginvalidasi lewat invalidateAndRefresh', () => {
    for (const dir of ['kegiatan', 'peserta', 'arsip-webinar', 'berita', 'publikasi', 'invoice', 'pengaturan-nomor']) {
      const src = readFileSync(path.join(PANEL, dir, 'actions.ts'), 'utf8')
      assert.match(src, /^'use server'/, dir)
      assert.match(src, /invalidate: invalidateAndRefresh/, dir)
      const exported = [...src.matchAll(/export async function (\w+)/g)].map((m) => m[1])
      assert.ok(exported.length > 0, dir)
      for (const name of exported) {
        const body = src.slice(src.indexOf(`export async function ${name}`))
        const firstLines = body.split('\n').slice(0, 3).join('\n')
        assert.match(firstLines, /const auth = await authorizeAction\(/, `${dir}.${name}`)
      }
    }
  })
  test('rute ekspor peserta memakai requireAdminApi (tanpa sesi -> 401)', () => {
    const src = readFileSync(path.join(ROOT, 'lib', 'admin', 'export-route.ts'), 'utf8')
    const fn = src.slice(src.indexOf('export async function participantsExportGet'))
    assert.match(fn.split('\n').slice(0, 4).join('\n'), /requireAdminApi\(req\)/)
  })
})

// ---------- validasi formulir ----------

describe('validasi kegiatan', () => {
  test('valid + perapian', () => {
    const r = activityCreateSchema.parse({ ...validActivity, terbit: 'on', deskripsi: 'Baris 1\r\n\r\nBaris 2', youtube_url: ' https://youtu.be/x ' })
    assert.equal(r.terbit, true)
    assert.equal(r.pendaftaran_dibuka, false)
    assert.equal(r.deskripsi, 'Baris 1\n\nBaris 2')
    assert.equal(r.youtube_url, 'https://youtu.be/x')
    assert.equal(r.penyaji, null)
  })
  test('batas panjang tema 300, deskripsi 5000', () => {
    assert.equal(activityCreateSchema.safeParse({ ...validActivity, tema: 'x'.repeat(300) }).success, true)
    assert.equal(activityCreateSchema.safeParse({ ...validActivity, tema: 'x'.repeat(301) }).success, false)
    assert.equal(activityCreateSchema.safeParse({ ...validActivity, tema: '' }).success, false)
    assert.equal(activityCreateSchema.safeParse({ ...validActivity, deskripsi: 'x'.repeat(5000) }).success, true)
    assert.equal(activityCreateSchema.safeParse({ ...validActivity, deskripsi: 'x'.repeat(5001) }).success, false)
  })
  test('URL javascript:/data:/relatif ditolak', () => {
    for (const bad of ['javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,x', '//contoh.test/a', 'ftp://contoh.test', 'https://']) {
      const r = activityCreateSchema.safeParse({ ...validActivity, materi_url: bad })
      assert.equal(r.success, false, bad)
      assert.ok(!r.success && r.error.issues.some((i) => i.path[0] === 'materi_url'))
    }
  })
  test('tanggal terbalik / tanggal selesai tanpa mulai / tanggal tidak ada ditolak', () => {
    const rev = activityCreateSchema.safeParse({ ...validActivity, tanggal: '2026-12-05', tanggal_selesai: '2026-12-04' })
    assert.equal(rev.success, false)
    assert.ok(!rev.success && rev.error.issues[0].path[0] === 'tanggal_selesai')
    assert.equal(activityCreateSchema.safeParse({ ...validActivity, tanggal: '', tanggal_selesai: '2026-12-04' }).success, false)
    assert.equal(activityCreateSchema.safeParse({ ...validActivity, tanggal: '2026-02-30', tanggal_selesai: '' }).success, false)
    assert.equal(activityCreateSchema.safeParse({ ...validActivity, tanggal_selesai: '2026-12-01' }).success, true, 'sama dengan mulai boleh')
    assert.equal(activityUpdateSchema.safeParse({ ...validActivity, id: '7', tanggal: '2026-12-05', tanggal_selesai: '2026-12-01' }).success, false)
  })
  test('jenis hanya Kegiatan/Webinar/Conference', () => {
    assert.equal(activityCreateSchema.safeParse({ ...validActivity, jenis: 'Lain' }).success, false)
  })
})

describe('validasi arsip, berita, publikasi, invoice, nomor, kehadiran', () => {
  test('arsip: tanggal & tema wajib, URL http(s)', () => {
    assert.equal(archiveCreateSchema.safeParse({ tanggal: '2020-05-01', tema: 'Webinar lama' }).success, true)
    assert.equal(archiveCreateSchema.safeParse({ tanggal: '', tema: 'Webinar lama' }).success, false)
    assert.equal(archiveCreateSchema.safeParse({ tanggal: '2020-05-01', tema: 'x'.repeat(301) }).success, false)
    assert.equal(archiveCreateSchema.safeParse({ tanggal: '2020-05-01', tema: 'Webinar', youtube_url: 'javascript:alert(1)' }).success, false)
  })
  test('berita: slug, ringkasan ≤500, isi ≤20000, gambar http(s), status', () => {
    const base = { judul: 'Berita Uji', tanggal: '2026-12-03', status: 'Draft' }
    assert.equal(newsCreateSchema.parse(base).slug, null, 'slug kosong -> otomatis')
    assert.equal(newsCreateSchema.parse({ ...base, slug: 'berita-uji-2' }).slug, 'berita-uji-2')
    for (const bad of ['Berita Uji', 'berita_uji', 'berita/uji', 'x'.repeat(121), 'é']) {
      assert.equal(newsCreateSchema.safeParse({ ...base, slug: bad }).success, false, bad)
    }
    assert.equal(newsCreateSchema.safeParse({ ...base, ringkasan: 'x'.repeat(500) }).success, true)
    assert.equal(newsCreateSchema.safeParse({ ...base, ringkasan: 'x'.repeat(501) }).success, false)
    assert.equal(newsCreateSchema.safeParse({ ...base, isi: 'x'.repeat(20000) }).success, true)
    assert.equal(newsCreateSchema.safeParse({ ...base, isi: 'x'.repeat(20001) }).success, false)
    assert.equal(newsCreateSchema.safeParse({ ...base, judul: 'x'.repeat(201) }).success, false)
    assert.equal(newsCreateSchema.safeParse({ ...base, gambar_url: 'javascript:alert(1)' }).success, false)
    assert.equal(newsCreateSchema.safeParse({ ...base, status: 'Published' }).success, false)
    assert.equal(newsCreateSchema.safeParse({ ...base, tanggal: '03-12-2026' }).success, false)
  })
  test('publikasi: judul ≤300, tahun 1900–2100, jenis, URL', () => {
    const base = { judul: 'Makalah Uji', jenis: 'Prosiding' }
    assert.equal(publicationCreateSchema.parse({ ...base, tahun: '1900' }).tahun, 1900)
    assert.equal(publicationCreateSchema.parse({ ...base, tahun: '' }).tahun, null)
    for (const t of ['1899', '2101', '20x6', '19999']) assert.equal(publicationCreateSchema.safeParse({ ...base, tahun: t }).success, false, t)
    assert.equal(publicationCreateSchema.safeParse({ ...base, judul: 'x'.repeat(301) }).success, false)
    assert.equal(publicationCreateSchema.safeParse({ ...base, jenis: 'Buku' }).success, false)
    assert.equal(publicationCreateSchema.safeParse({ ...base, url: 'javascript:alert(1)' }).success, false)
  })
  test('invoice: jumlah > 0, target anggota/peserta, id valid', () => {
    assert.deepEqual(invoiceCreateSchema.parse({ target: 'anggota', target_id: '5', jumlah: '150000' }), {
      target: 'anggota',
      target_id: 5,
      jumlah: '150000.00',
    })
    for (const j of ['0', '0.00', '-5', '150.000,00', '1e5', 'abc', '', '12345678901']) {
      assert.equal(invoiceCreateSchema.safeParse({ target: 'anggota', target_id: '5', jumlah: j }).success, false, j)
    }
    assert.equal(invoiceCreateSchema.safeParse({ target: 'admin', target_id: '5', jumlah: '1' }).success, false)
    assert.equal(invoiceCreateSchema.safeParse({ target: 'peserta', target_id: '0', jumlah: '1' }).success, false)
    assert.equal(invoiceCreateSchema.safeParse({ target: 'peserta', target_id: '1 OR 1=1', jumlah: '1' }).success, false)
  })
  test('pengaturan nomor: hanya token [TAHUN]/[NOMOR], penghitung bilangan bulat', () => {
    const ok = numberSettingSchema.safeParse({ jenis: 'invoice', pola: 'INV-[TAHUN]-[NOMOR]', penghitung_terakhir: '12' })
    assert.ok(ok.success && ok.data.penghitung_terakhir === 12)
    for (const pola of ['INV-[TAHUN]', 'INV-[NOMOR]-[NOMOR]', 'INV-[BULAN]-[NOMOR]', 'INV [NOMOR]', '<b>[NOMOR]', '[TAHUN][TAHUN][NOMOR]', '']) {
      assert.equal(numberSettingSchema.safeParse({ jenis: 'invoice', pola, penghitung_terakhir: '1' }).success, false, pola)
    }
    for (const c of ['-1', '1.5', 'x', '99999999999']) {
      assert.equal(numberSettingSchema.safeParse({ jenis: 'invoice', pola: '[NOMOR]', penghitung_terakhir: c }).success, false, c)
    }
    assert.equal(numberSettingSchema.safeParse({ jenis: "x' OR 1", pola: '[NOMOR]', penghitung_terakhir: '1' }).success, false)
  })
  test('kehadiran hanya Terdaftar/Hadir/Tidak Hadir', () => {
    assert.equal(attendanceSchema.safeParse({ id: '1', status_kehadiran: 'Hadir' }).success, true)
    assert.equal(attendanceSchema.safeParse({ id: '1', status_kehadiran: 'Absen' }).success, false)
  })
  test('parameter URL tanggal/id', () => {
    assert.equal(parseDateParam('2026-12-03'), '2026-12-03')
    for (const v of ['2026-13-01', "2026-12-03' OR 1", '', undefined]) assert.equal(parseDateParam(v), undefined)
    assert.equal(parseIdParam('12'), 12)
    for (const v of ['0', '-1', '1;DROP', 'abc']) assert.equal(parseIdParam(v), undefined)
  })
})

// ---------- alur aksi ----------

function entityDeps<C>(over: Partial<EntityDeps<C>> = {}) {
  const calls: string[] = []
  const tags: string[][] = []
  const deps: EntityDeps<C> = {
    create: async () => {
      calls.push('create')
      return { ok: true, id: 11 }
    },
    update: async (id) => {
      calls.push(`update:${id}`)
      return { ok: true }
    },
    remove: async (id) => {
      calls.push(`remove:${id}`)
      return { ok: true }
    },
    invalidate: (t) => tags.push(t),
    ...over,
  }
  return { deps, calls, tags }
}

describe('alur kegiatan/arsip/berita/publikasi', () => {
  test('buat kegiatan -> invalidasi public:activities; input tidak valid tidak memanggil DB', async () => {
    const e = entityDeps<ActivityValues>()
    const ok = await saveEntityFlow(ACTIVITY_SPEC, e.deps, actor, { ...validActivity, terbit: 'on' }, 'create')
    assert.equal(ok.status, 'ok')
    assert.equal(ok.data?.id, '11')
    assert.deepEqual(e.tags, [[PUBLIC_TAGS.activities]])
    const bad = await saveEntityFlow(ACTIVITY_SPEC, e.deps, actor, { ...validActivity, tanggal_selesai: '2026-11-01' }, 'create')
    assert.equal(bad.status, 'error')
    assert.ok(bad.fieldErrors?.tanggal_selesai)
    assert.equal(bad.values?.tema, validActivity.tema, 'isian dikembalikan')
    assert.deepEqual(e.calls, ['create'])
  })
  test('ubah: id tidak valid -> tidak ditemukan, tanpa DB', async () => {
    const e = entityDeps<ActivityValues>()
    const r = await saveEntityFlow(ACTIVITY_SPEC, e.deps, actor, { ...validActivity, id: '1 OR 1=1' }, 'update')
    assert.equal(r.message, failMessage('not_found'))
    assert.deepEqual(e.calls, [])
    const ok = await saveEntityFlow(ACTIVITY_SPEC, e.deps, actor, { ...validActivity, id: '4' }, 'update')
    assert.equal(ok.status, 'ok')
    assert.deepEqual(e.calls, ['update:4'])
  })
  test('hapus kegiatan berpeserta/berinvoice ditolak dengan saran sembunyikan; tanpa invalidasi', async () => {
    for (const field of ['peserta', 'invoice']) {
      const e = entityDeps<ActivityValues>({ remove: async () => ({ ok: false, code: 'conflict', field }) })
      const r = await deleteEntityFlow(ACTIVITY_SPEC, e.deps, actor, { id: '3' })
      assert.equal(r.status, 'error')
      assert.match(r.message, /tidak dapat dihapus/)
      assert.match(r.message, /Terbit/)
      assert.deepEqual(e.tags, [])
    }
    const e = entityDeps<ActivityValues>()
    const r = await deleteEntityFlow(ACTIVITY_SPEC, e.deps, actor, { id: '3' })
    assert.equal(r.status, 'ok')
    assert.deepEqual(e.tags, [[PUBLIC_TAGS.activities]])
  })
  test('berita: slug duplikat -> galat di field slug; sukses -> public:news', async () => {
    const dup = entityDeps<NewsValues>({ create: async () => ({ ok: false, code: 'duplicate' }) })
    const r = await saveEntityFlow(NEWS_SPEC, dup.deps, actor, { judul: 'Berita', slug: 'berita', tanggal: '2026-12-03', status: 'Terbit' }, 'create')
    assert.equal(r.status, 'error')
    assert.ok(r.fieldErrors?.slug)
    const e = entityDeps<NewsValues>()
    let seen: NewsValues | undefined
    e.deps.create = async (input) => {
      seen = input
      return { ok: true, id: 5 }
    }
    const ok = await saveEntityFlow(NEWS_SPEC, e.deps, actor, { judul: '<b>Halo</b>', tanggal: '2026-12-03', status: 'Terbit', isi: '<script>x</script>' }, 'create')
    assert.equal(ok.status, 'ok')
    assert.equal(seen?.judul, '<b>Halo</b>', 'disimpan apa adanya sebagai teks (di-escape saat render)')
    assert.equal(seen?.slug, null)
    assert.deepEqual(e.tags, [[PUBLIC_TAGS.news]])
  })
  test('arsip & publikasi menginvalidasi tag masing-masing', async () => {
    const a = entityDeps()
    await saveEntityFlow(ARCHIVE_SPEC, a.deps, actor, { tanggal: '2020-01-02', tema: 'Arsip uji' }, 'create')
    assert.deepEqual(a.tags, [[PUBLIC_TAGS.archives]])
    const p = entityDeps()
    await deleteEntityFlow(PUBLICATION_SPEC, p.deps, actor, { id: '2' })
    assert.deepEqual(p.tags, [[PUBLIC_TAGS.publications]])
  })
})

describe('alur peserta', () => {
  test('ubah kehadiran (enum) & hapus berinvoice ditolak', async () => {
    const calls: string[] = []
    const deps = {
      setAttendance: async (id: number, s: string) => {
        calls.push(`${id}:${s}`)
        return { ok: true as const }
      },
      remove: async () => ({ ok: false as const, code: 'conflict', field: 'invoice' }),
      invalidate: () => {},
    }
    assert.equal((await attendanceFlow(deps, actor, { id: '4', status_kehadiran: 'Hadir' })).status, 'ok')
    assert.equal((await attendanceFlow(deps, actor, { id: '4', status_kehadiran: 'Hadir; DROP' })).status, 'error')
    assert.deepEqual(calls, ['4:Hadir'])
    const del = await deleteParticipantFlow(deps, actor, { id: '4' })
    assert.match(del.message, /invoice/)
  })
})

/** Meniru updateInvoiceStatus: transisi dicek dengan aturan yang sama (canTransitionInvoice) dalam "transaksi". */
function fakeInvoices(initial: InvoiceStatus) {
  let status: InvoiceStatus = initial
  let counter = 0
  const created: string[] = []
  const deps: InvoiceDeps = {
    create: async (input) => {
      if (input.anggota_id === 404 || input.peserta_id === 404) return { ok: false, code: 'not_found' }
      counter++
      const nomor = `INV-2026-${String(counter).padStart(3, '0')}`
      created.push(nomor)
      return { ok: true, id: counter, nomor_invoice: nomor }
    },
    setStatus: async (_id, to, a) => {
      if (!canTransitionInvoice(status, to, { superadmin: a.superadmin === true })) return { ok: false, code: 'conflict' }
      const from = status
      status = to
      return { ok: true, from, to }
    },
    invalidate: () => {},
  }
  return { deps, created, get status() { return status } }
}

describe('invoice', () => {
  test('buat: jumlah > 0 dan tepat satu pihak; nomor dari generator', async () => {
    const f = fakeInvoices('Pending')
    const ok = await createInvoiceFlow(f.deps, actor, { target: 'peserta', target_id: '7', jumlah: '250000.5' })
    assert.equal(ok.status, 'ok')
    assert.equal(ok.data?.nomor_invoice, 'INV-2026-001')
    const zero = await createInvoiceFlow(f.deps, actor, { target: 'anggota', target_id: '7', jumlah: '0' })
    assert.ok(zero.fieldErrors?.jumlah)
    const missing = await createInvoiceFlow(f.deps, actor, { target: 'anggota', target_id: '404', jumlah: '1' })
    assert.ok(missing.fieldErrors?.target_id)
    assert.deepEqual(f.created, ['INV-2026-001'])
  })
  test('transisi: Pending->Paid oleh pengurus; Paid tidak bisa kembali tanpa superadmin', async () => {
    const f = fakeInvoices('Pending')
    assert.equal((await invoiceStatusFlow(f.deps, actor, { id: '1', status: 'Paid' })).status, 'ok')
    const back = await invoiceStatusFlow(f.deps, actor, { id: '1', status: 'Pending' })
    assert.equal(back.message, INVOICE_TRANSITION_DENIED)
    assert.equal((await invoiceStatusFlow(f.deps, actor, { id: '1', status: 'Failed' })).status, 'error')
    assert.equal(f.status, 'Paid')
    assert.equal((await invoiceStatusFlow(f.deps, superActor, { id: '1', status: 'Pending' })).status, 'ok', 'superadmin boleh koreksi')
    assert.equal(f.status, 'Pending')
  })
  test('transisi lain: Pending->Failed->Pending/Paid; status sama & status liar ditolak', async () => {
    const f = fakeInvoices('Pending')
    assert.equal((await invoiceStatusFlow(f.deps, actor, { id: '1', status: 'Pending' })).status, 'error')
    assert.equal((await invoiceStatusFlow(f.deps, actor, { id: '1', status: 'Failed' })).status, 'ok')
    assert.equal((await invoiceStatusFlow(f.deps, actor, { id: '1', status: 'Paid' })).status, 'ok')
    assert.equal((await invoiceStatusFlow(f.deps, actor, { id: '1', status: 'Refunded' })).status, 'error')
  })
  test('format rupiah', () => {
    assert.match(formatRupiah('150000.00'), /150\.000,00/)
  })
})

describe('pengaturan nomor', () => {
  function deps(cur = { pola: 'INV-[TAHUN]-[NOMOR]', penghitung_terakhir: 10 }) {
    const updates: unknown[] = []
    const d: NumberSettingDeps = {
      get: async (jenis) => (jenis === 'invoice' ? cur : null),
      update: async (_j, patch) => {
        updates.push(patch)
        return { ok: true }
      },
      invalidate: () => {},
    }
    return { d, updates }
  }
  test('penghitung hanya boleh naik', async () => {
    const { d, updates } = deps()
    const down = await numberSettingFlow(d, superActor, { jenis: 'invoice', pola: 'INV-[TAHUN]-[NOMOR]', penghitung_terakhir: '9' })
    assert.ok(down.fieldErrors?.penghitung_terakhir)
    const same = await numberSettingFlow(d, superActor, { jenis: 'invoice', pola: 'INV-[TAHUN]-[NOMOR]', penghitung_terakhir: '10' })
    assert.equal(same.message, 'Tidak ada perubahan.')
    const up = await numberSettingFlow(d, superActor, { jenis: 'invoice', pola: 'INV/[TAHUN]/[NOMOR]', penghitung_terakhir: '20' })
    assert.equal(up.status, 'ok')
    assert.deepEqual(updates, [{ pola: 'INV/[TAHUN]/[NOMOR]', penghitung_terakhir: 20 }])
  })
  test('pola tidak valid / jenis tidak dikenal ditolak tanpa update', async () => {
    const { d, updates } = deps()
    assert.ok((await numberSettingFlow(d, superActor, { jenis: 'invoice', pola: 'INV-{NOMOR}', penghitung_terakhir: '11' })).fieldErrors?.pola)
    assert.equal((await numberSettingFlow(d, superActor, { jenis: 'lain', pola: '[NOMOR]', penghitung_terakhir: '11' })).status, 'error')
    assert.deepEqual(updates, [])
  })
})

// ---------- CSV & XSS ----------

describe('ekspor CSV peserta aman', () => {
  test('header tetap; sel rumus dinetralkan; BOM + CRLF', () => {
    const csv = toCsv(PARTICIPANT_CSV_HEADER, [
      ['=HYPERLINK("http://jahat.example")', 'a@contoh.test', '+62 Universitas', 'Hadir', '03 Des 2026 10.00 WIB'],
      ['Budi, S.T.', '@x', null, 'Terdaftar', 'x'],
    ])
    const lines = csv.replace(/^﻿/, '').split('\r\n')
    assert.equal(lines[0], 'nama,email,institusi,status_kehadiran,terdaftar')
    assert.ok(lines[1].startsWith(`"'=HYPERLINK(""http://jahat.example"")"`))
    assert.ok(lines[1].includes(",'+62 Universitas,"))
    assert.ok(lines[2].startsWith('"Budi, S.T.",\'@x,,Terdaftar'))
  })
})

describe('XSS: berita & kegiatan tampil sebagai teks', () => {
  test('toParagraphs: baris kosong = paragraf, tanpa HTML', () => {
    assert.deepEqual(toParagraphs('A\nB\n\n\nC\r\n\r\nD'), ['A\nB', 'C', 'D'])
    assert.deepEqual(toParagraphs('  \n \n'), [])
    assert.deepEqual(toParagraphs('<script>alert(1)</script>'), ['<script>alert(1)</script>'])
  })
  test('pratinjau isi berita & tema kegiatan di-escape React', () => {
    const script = `
      import { createElement as h } from 'react'
      import { renderToStaticMarkup } from 'react-dom/server'
      const [isi, tema] = process.argv.slice(1)
      const paras = isi.split(/\\n\\s*\\n+/)
      const html = renderToStaticMarkup(h('div', null,
        h('div', { className: 'adm-preview' }, ...paras.map((p, i) => h('p', { key: i }, p))),
        h('table', null, h('tbody', null, h('tr', null, h('th', { scope: 'row' }, h('a', { href: '/admin/kegiatan/1' }, tema)))))))
      process.stdout.write(html)
    `
    const isi = '<img src=x onerror=alert(1)>\n\n<script>alert(2)</script>'
    const tema = '"><svg onload=alert(3)>'
    const out = execFileSync(process.execPath, ['--input-type=module', '-e', script, isi, tema], { cwd: ROOT, encoding: 'utf8' })
    assert.ok(!out.includes('<script>') && !out.includes('<img') && !out.includes('<svg'), out)
    assert.ok(out.includes('&lt;script&gt;alert(2)&lt;/script&gt;'))
    assert.ok(out.includes('&lt;svg onload=alert(3)&gt;'))
  })
  test('formulir & halaman R8 tidak memakai dangerouslySetInnerHTML; tautan eksternal lewat ExternalLink', () => {
    const files = walk(PANEL).filter((f) => /\.(tsx?)$/.test(f))
    for (const f of files) {
      const src = readFileSync(f, 'utf8')
      assert.ok(!src.includes('dangerouslySetInnerHTML'), f)
      assert.ok(!/<a\s[^>]*href=\{[a-z]+\.(youtube_url|materi_url|url|gambar_url)\}/.test(src), `${f}: URL konten harus lewat ExternalLink`)
    }
  })
})

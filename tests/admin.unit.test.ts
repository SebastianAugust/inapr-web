// Tes unit panel admin R7 tanpa MySQL/Next: otorisasi aksi, peta peran, alur verifikasi (setujui dua kali),
// validasi input, CSV-injection, XSS (render sebagai teks), akun admin, ganti kata sandi.
// Perilaku yang sama terhadap MySQL sungguhan: tests/db.integration.test.ts + scripts/test-admin.mjs (TIDAK DIJALANKAN tanpa DB).
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { failMessage, gate, GATE_MESSAGES, type GateSession } from '../lib/admin/action-core.ts'
import {
  changeOwnPasswordFlow,
  generateTemporaryPassword,
  isSelfOperationBlocked,
  removesLastSuperadmin,
  type OwnPasswordDeps,
} from '../lib/admin/accounts-core.ts'
import { csvSafeCell, MEMBER_CSV_HEADER, toCsv } from '../lib/admin/csv.ts'
import {
  approveRegistrationFlow,
  createMemberFlow,
  deactivateMemberFlow,
  rejectRegistrationFlow,
  updateMemberFlow,
  type MemberDeps,
  type RegistrationDeps,
  type VerifyFn,
} from '../lib/admin/flows.ts'
import { safeHttpUrl } from '../lib/admin/format.ts'
import { ADMIN_THEME_DEFAULT, ADMIN_THEME_KEY, ADMIN_THEME_SCRIPT, ADMIN_THEME_SRC, readStoredTheme } from '../lib/admin/theme.ts'
import { ADMIN_NAV, isNavActive, navFor, requiredRoleFor } from '../lib/admin/nav.ts'
import {
  adminCreateSchema,
  buildQuery,
  changePasswordSchema,
  formFields,
  memberCreateSchema,
  memberUpdateSchema,
  parseEnum,
  parsePage,
  parseQuery,
  parseYesNo,
  rejectSchema,
} from '../lib/admin/schemas.ts'
import { checkPasswordStrength } from '../lib/auth/password.ts'
import type { Mailer } from '../lib/mailer.ts'
import { PUBLIC_TAGS } from '../lib/public-tags.ts'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const pengurus: GateSession = { adminId: 2, sessionId: 20, nama: 'Pengurus Uji', peran: 'pengurus' }
const superadmin: GateSession = { adminId: 1, sessionId: 10, nama: 'Super Uji', peran: 'superadmin' }
const actor = { adminId: 1, ip: '127.0.0.1' }

// ---------- otorisasi ----------

describe('otorisasi aksi (gate)', () => {
  test('tanpa sesi -> unauthenticated (dipetakan ke redirect /admin/login)', () => {
    assert.deepEqual(gate({ status: 'none' }, { sameOrigin: true }), { ok: false, reason: 'unauthenticated' })
    assert.deepEqual(gate({ status: 'none' }, { sameOrigin: true, role: 'superadmin' }), { ok: false, reason: 'unauthenticated' })
  })
  test('asal lintas situs ditolak SEBELUM sesi dibaca', () => {
    assert.deepEqual(gate({ status: 'ok', session: superadmin }, { sameOrigin: false }), { ok: false, reason: 'bad_origin' })
  })
  test('DB tidak tersedia -> unavailable', () => {
    assert.deepEqual(gate({ status: 'unavailable' }, { sameOrigin: true }), { ok: false, reason: 'unavailable' })
  })
  test('pengurus tidak bisa menjalankan aksi superadmin', () => {
    assert.deepEqual(gate({ status: 'ok', session: pengurus }, { sameOrigin: true, role: 'superadmin' }), { ok: false, reason: 'forbidden' })
    assert.match(GATE_MESSAGES.forbidden, /ditolak/)
  })
  test('pengurus boleh aksi umum; superadmin boleh semuanya', () => {
    assert.equal(gate({ status: 'ok', session: pengurus }, { sameOrigin: true }).ok, true)
    assert.equal(gate({ status: 'ok', session: pengurus }, { sameOrigin: true, role: 'pengurus' }).ok, true)
    assert.equal(gate({ status: 'ok', session: superadmin }, { sameOrigin: true, role: 'superadmin' }).ok, true)
    assert.equal(gate({ status: 'ok', session: superadmin }, { sameOrigin: true, role: 'pengurus' }).ok, true)
  })
})

describe('peta navigasi & peran halaman', () => {
  test('pengurus tidak melihat menu superadmin', () => {
    const hrefs = navFor('pengurus').map((i) => i.href)
    for (const h of ['/admin/akun', '/admin/pengaturan-nomor', '/admin/audit-log']) assert.ok(!hrefs.includes(h), h)
    for (const h of ['/admin', '/admin/pendaftaran', '/admin/anggota', '/admin/kegiatan']) assert.ok(hrefs.includes(h), h)
  })
  test('superadmin melihat semua menu', () => {
    assert.equal(navFor('superadmin').length, ADMIN_NAV.length)
  })
  test('peran minimum per path (termasuk sub-halaman)', () => {
    assert.equal(requiredRoleFor('/admin/akun'), 'superadmin')
    assert.equal(requiredRoleFor('/admin/akun/7'), 'superadmin')
    assert.equal(requiredRoleFor('/admin/audit-log'), 'superadmin')
    assert.equal(requiredRoleFor('/admin/anggota/3'), 'pengurus')
    assert.equal(requiredRoleFor('/admin/akunx'), 'pengurus')
  })
  test('halaman superadmin di kode memanggil requireRole(superadmin); semua halaman panel memanggil DAL', () => {
    const panel = path.join(ROOT, 'app', 'admin', '(panel)')
    const pages = walk(panel).filter((f) => f.endsWith('page.tsx'))
    assert.ok(pages.length >= 12)
    for (const file of pages) {
      const src = readFileSync(file, 'utf8')
      const rel = path.relative(panel, file).split(path.sep).join('/')
      const route = '/admin' + (rel === 'page.tsx' ? '' : '/' + rel.replace(/\/page\.tsx$/, ''))
      if (requiredRoleFor(route.replace(/\[id\]/, '1')) === 'superadmin') {
        assert.match(src, /requireRole\('superadmin'\)/, `${rel} wajib requireRole('superadmin')`)
      } else {
        assert.match(src, /require(Admin|Role)\(/, `${rel} wajib memanggil requireAdmin/requireRole`)
      }
    }
  })
  test('setiap server action diawali authorizeAction (akun: superadmin)', () => {
    const panel = path.join(ROOT, 'app', 'admin', '(panel)')
    const files = walk(panel).filter((f) => f.endsWith('actions.ts'))
    assert.ok(files.length >= 4)
    for (const file of files) {
      const src = readFileSync(file, 'utf8')
      assert.match(src, /^'use server'/)
      const exported = [...src.matchAll(/export async function (\w+)/g)].map((m) => m[1])
      assert.ok(exported.length > 0)
      for (const name of exported) {
        const body = src.slice(src.indexOf(`export async function ${name}`))
        const next = body.indexOf('\nexport ', 1)
        const fn = next > 0 ? body.slice(0, next) : body
        assert.match(fn, /authorizeAction\(|return simple\(/, `${name} wajib authorizeAction`)
      }
      if (file.includes(`${path.sep}akun${path.sep}`)) {
        const calls = [...src.matchAll(/authorizeAction\(([^)]*)\)/g)].map((m) => m[1])
        assert.ok(calls.length > 0 && calls.every((c) => c === "'superadmin'"), 'aksi akun hanya superadmin')
      }
    }
  })
  test('isNavActive', () => {
    assert.equal(isNavActive('/admin', '/admin'), true)
    assert.equal(isNavActive('/admin/anggota', '/admin'), false)
    assert.equal(isNavActive('/admin/anggota/5', '/admin/anggota'), true)
  })
})

// ---------- verifikasi pendaftaran ----------

/** Meniru verifyRegistration di MySQL: baris dikunci (antrean), hanya dari Pending, ID terbit sekali. */
function fakeRegistrationDb() {
  const regs = new Map<number, { status: string; member_id: string | null }>([
    [1, { status: 'Pending', member_id: null }],
    [2, { status: 'Pending', member_id: null }],
  ])
  let counter = 0
  let lock: Promise<unknown> = Promise.resolve()
  const issued: string[] = []
  const verify: VerifyFn = (id, action, _actor, alasan) => {
    const run = async () => {
      await new Promise((r) => setTimeout(r, 2))
      const reg = regs.get(id)
      if (!reg) return { ok: false as const, code: 'not_found' }
      if (reg.status !== 'Pending') return { ok: false as const, code: 'not_pending' }
      if (action === 'Rejected' && !alasan) return { ok: false as const, code: 'invalid', field: 'alasan_penolakan' }
      let memberId: string | null = null
      if (action === 'Approved') {
        counter++
        memberId = `INAPR-2026-${String(counter).padStart(3, '0')}`
        issued.push(memberId)
      }
      reg.status = action
      reg.member_id = memberId
      return { ok: true as const, status: action, member_id: memberId, penerima: { nama: 'Uji', email: 'uji@contoh.test' } }
    }
    const p = lock.then(run)
    lock = p.catch(() => undefined)
    return p
  }
  return { regs, verify, issued }
}

function fakeMailer() {
  const calls: string[] = []
  const mailer: Mailer = {
    sendMemberApproved: async () => {
      calls.push('approved')
      return { sent: false, skipped: true }
    },
    sendMemberRejected: async () => {
      calls.push('rejected')
      return { sent: false, skipped: true }
    },
  }
  return { mailer, calls }
}

describe('verifikasi pendaftaran (alur aksi)', () => {
  test('setujui dua kali (berurutan) tidak menerbitkan ID ganda', async () => {
    const fake = fakeRegistrationDb()
    const mail = fakeMailer()
    const tags: string[] = []
    const deps: RegistrationDeps = { verify: fake.verify, mailer: mail.mailer, invalidate: (t) => tags.push(...t) }
    const a = await approveRegistrationFlow(deps, actor, { id: '1' })
    const b = await approveRegistrationFlow(deps, actor, { id: '1' })
    assert.equal(a.status, 'ok')
    assert.equal(a.data?.member_id, 'INAPR-2026-001')
    assert.match(a.message, /INAPR-2026-001/)
    assert.equal(b.status, 'error')
    assert.equal(b.message, failMessage('not_pending'))
    assert.deepEqual(fake.issued, ['INAPR-2026-001'])
    assert.deepEqual(mail.calls, ['approved'])
    assert.deepEqual(tags, [PUBLIC_TAGS.members])
  })
  test('setujui dua kali paralel (klik ganda) -> satu ID', async () => {
    const fake = fakeRegistrationDb()
    const deps: RegistrationDeps = { verify: fake.verify, mailer: fakeMailer().mailer, invalidate: () => {} }
    const results = await Promise.all([1, 2, 3].map(() => approveRegistrationFlow(deps, actor, { id: '2' })))
    assert.equal(results.filter((r) => r.status === 'ok').length, 1)
    assert.equal(fake.issued.length, 1)
  })
  test('tolak: alasan wajib dan maks. 500; tolak lalu setujui ditolak', async () => {
    const fake = fakeRegistrationDb()
    const mail = fakeMailer()
    const deps: RegistrationDeps = { verify: fake.verify, mailer: mail.mailer, invalidate: () => {} }
    const empty = await rejectRegistrationFlow(deps, actor, { id: '1', alasan: '   ' })
    assert.equal(empty.status, 'error')
    assert.ok(empty.fieldErrors?.alasan)
    const long = await rejectRegistrationFlow(deps, actor, { id: '1', alasan: 'x'.repeat(501) })
    assert.ok(long.fieldErrors?.alasan)
    assert.equal(long.values?.alasan.length, 501, 'isian dikembalikan agar tidak hilang')
    assert.equal(fake.regs.get(1)?.status, 'Pending')
    const ok = await rejectRegistrationFlow(deps, actor, { id: '1', alasan: 'Bukti bayar tidak terbaca.' })
    assert.equal(ok.status, 'ok')
    const after = await approveRegistrationFlow(deps, actor, { id: '1' })
    assert.equal(after.message, failMessage('not_pending'))
    assert.deepEqual(fake.issued, [])
    assert.deepEqual(mail.calls, ['rejected'])
  })
  test('id tidak valid tidak memanggil DB', async () => {
    let called = 0
    const deps: RegistrationDeps = {
      verify: async () => {
        called++
        return { ok: false, code: 'not_found' }
      },
      mailer: fakeMailer().mailer,
      invalidate: () => {},
    }
    for (const id of ['0', '-1', '1 OR 1=1', 'abc', '99999999999', '']) {
      const r = await approveRegistrationFlow(deps, actor, { id })
      assert.equal(r.status, 'error', id)
    }
    assert.equal(called, 0)
  })
  test('email gagal tidak menggagalkan persetujuan', async () => {
    const fake = fakeRegistrationDb()
    const mailer: Mailer = {
      sendMemberApproved: async () => {
        throw new Error('smtp mati')
      },
      sendMemberRejected: async () => ({ sent: false }),
    }
    const origError = console.error
    console.error = () => {}
    try {
      const r = await approveRegistrationFlow({ verify: fake.verify, mailer, invalidate: () => {} }, actor, { id: '1' })
      assert.equal(r.status, 'ok')
    } finally {
      console.error = origError
    }
  })
})

// ---------- anggota ----------

function memberDeps(initial: { status: 'Pending' | 'Active' | 'Inactive' | 'Rejected'; member_id: string | null }) {
  const calls: string[] = []
  const tags: string[] = []
  const deps: MemberDeps = {
    create: async (input) => {
      calls.push('create')
      if (input.email === 'ada@contoh.test') return { ok: false, code: 'duplicate' }
      return { ok: true, id: 9, member_id: 'INAPR-2026-009' }
    },
    get: async () => ({ ok: true, item: { ...initial } }),
    update: async () => {
      calls.push('update')
      return { ok: true }
    },
    setStatus: async (_id, status) => {
      calls.push(`status:${status}`)
      return { ok: true }
    },
    invalidate: (t) => tags.push(...t),
  }
  return { deps, calls, tags }
}

describe('anggota (alur aksi)', () => {
  test('tambah manual: valid -> create + invalidasi public:members', async () => {
    const m = memberDeps({ status: 'Active', member_id: 'X' })
    const r = await createMemberFlow(m.deps, actor, { nama: '  Budi  Uji ', email: 'BUDI@Contoh.test', tahun_daftar: '2026', tampil_di_publik: 'on' })
    assert.equal(r.status, 'ok')
    assert.equal(r.data?.member_id, 'INAPR-2026-009')
    assert.deepEqual(m.tags, [PUBLIC_TAGS.members])
  })
  test('tambah manual: email duplikat -> galat di field email, tanpa invalidasi', async () => {
    const m = memberDeps({ status: 'Active', member_id: 'X' })
    const r = await createMemberFlow(m.deps, actor, { nama: 'Budi Uji', email: 'ada@contoh.test' })
    assert.equal(r.status, 'error')
    assert.ok(r.fieldErrors?.email)
    assert.equal(r.values?.nama, 'Budi Uji')
    assert.deepEqual(m.tags, [])
  })
  test('tambah manual: input tidak valid ditolak sebelum DB', async () => {
    const m = memberDeps({ status: 'Active', member_id: 'X' })
    const bad: Record<string, string>[] = [
      { nama: 'B' },
      { nama: 'x'.repeat(201) },
      { nama: 'Budi Uji', email: 'bukan-email' },
      { nama: 'Budi Uji', tahun_daftar: '1989' },
      { nama: 'Budi Uji', tahun_daftar: '20x6' },
      { nama: 'Budi Uji', institusi: 'x'.repeat(201) },
    ]
    for (const raw of bad) {
      const r = await createMemberFlow(m.deps, actor, raw)
      assert.equal(r.status, 'error', JSON.stringify(raw).slice(0, 60))
    }
    assert.deepEqual(m.calls, [])
  })
  test('ubah: Active tanpa Member ID ditolak; Pending tidak bisa diubah statusnya lewat formulir', async () => {
    const noId = memberDeps({ status: 'Inactive', member_id: null })
    const r1 = await updateMemberFlow(noId.deps, actor, { id: '3', nama: 'Budi Uji', status: 'Active' })
    assert.equal(r1.status, 'error')
    assert.deepEqual(noId.calls, [])
    const pending = memberDeps({ status: 'Pending', member_id: null })
    const r2 = await updateMemberFlow(pending.deps, actor, { id: '3', nama: 'Budi Uji', status: 'Inactive' })
    assert.equal(r2.status, 'error')
    assert.deepEqual(pending.calls, [])
    const r3 = await updateMemberFlow(pending.deps, actor, { id: '3', nama: 'Budi Uji', status: 'Pending' })
    assert.equal(r3.status, 'error', 'status di luar Active/Inactive ditolak zod')
  })
  test('ubah: data + status Active->Inactive', async () => {
    const m = memberDeps({ status: 'Active', member_id: 'INAPR-2026-001' })
    const r = await updateMemberFlow(m.deps, actor, { id: '3', nama: 'Budi Uji', status: 'Inactive' })
    assert.equal(r.status, 'ok')
    assert.deepEqual(m.calls, ['update', 'status:Inactive'])
    assert.deepEqual(m.tags, [PUBLIC_TAGS.members])
  })
  test('nonaktifkan', async () => {
    const m = memberDeps({ status: 'Active', member_id: 'A' })
    assert.equal((await deactivateMemberFlow(m.deps, actor, { id: '3' })).status, 'ok')
    assert.equal((await deactivateMemberFlow(m.deps, actor, { id: 'x' })).status, 'error')
    assert.deepEqual(m.calls, ['status:Inactive'])
  })
})

// ---------- validasi skema ----------

describe('validasi input (zod)', () => {
  test('anggota: perapian & tipe', () => {
    const r = memberCreateSchema.parse({ nama: ' A​di  Uji ', email: ' X@Contoh.TEST ', institusi: '', tahun_daftar: '' })
    assert.deepEqual(r, { nama: 'Adi Uji', email: 'x@contoh.test', institusi: null, tahun_daftar: null, tampil_di_publik: false })
    assert.equal(memberCreateSchema.parse({ nama: 'Adi Uji', tampil_di_publik: 'on' }).tampil_di_publik, true)
    assert.equal(memberUpdateSchema.safeParse({ id: '1', nama: 'Adi Uji', status: 'Rejected' }).success, false)
  })
  test('tolak: alasan baris baru dipertahankan, kosong ditolak', () => {
    assert.equal(rejectSchema.parse({ id: '5', alasan: 'Baris 1\r\nBaris 2' }).alasan, 'Baris 1\nBaris 2')
    assert.equal(rejectSchema.safeParse({ id: '5', alasan: '​' }).success, false)
    assert.equal(rejectSchema.safeParse({ id: '5', alasan: 'x'.repeat(500) }).success, true)
  })
  test('akun admin: peran & email', () => {
    assert.equal(adminCreateSchema.safeParse({ email: 'a@contoh.test', nama: 'Admin Uji', peran: 'root' }).success, false)
    assert.equal(adminCreateSchema.safeParse({ email: 'a@', nama: 'Admin Uji', peran: 'pengurus' }).success, false)
    assert.equal(adminCreateSchema.safeParse({ email: 'a@contoh.test', nama: 'Admin Uji', peran: 'superadmin' }).success, true)
  })
  test('ganti kata sandi: konfirmasi harus sama dan berbeda dari lama', () => {
    assert.equal(changePasswordSchema.safeParse({ lama: 'a', baru: 'b', konfirmasi: 'c' }).success, false)
    assert.equal(changePasswordSchema.safeParse({ lama: 'a', baru: 'a', konfirmasi: 'a' }).success, false)
    assert.equal(changePasswordSchema.safeParse({ lama: 'a', baru: 'b', konfirmasi: 'b' }).success, true)
  })
  test('parameter URL', () => {
    assert.equal(parsePage('3'), 3)
    for (const v of ['0', '-1', 'abc', '1e3', '9999999', undefined]) assert.equal(parsePage(v), 1)
    assert.equal(parsePage(['4', '5']), 4)
    assert.equal(parseQuery('  a   b  '), 'a b')
    assert.equal(parseQuery('x'.repeat(300)).length, 100)
    assert.equal(parseEnum("Pending' OR '1'='1", ['Pending', 'Approved'] as const), undefined)
    assert.equal(parseEnum('Approved', ['Pending', 'Approved'] as const), 'Approved')
    assert.equal(parseYesNo('ya'), true)
    assert.equal(parseYesNo('1'), undefined)
    assert.equal(buildQuery({ status: 'Pending', q: 'a&b=c', page: 1 }), '?status=Pending&q=a%26b%3Dc')
    assert.equal(buildQuery({ page: 2 }), '?page=2')
  })
  test('formFields hanya mengambil string yang diminta', () => {
    const fd = new FormData()
    fd.set('nama', 'Adi')
    fd.set('peran', 'superadmin')
    fd.set('berkas', new Blob(['x']), 'x.txt')
    assert.deepEqual(formFields(fd, ['nama', 'berkas', 'email']), { nama: 'Adi' })
  })
})

// ---------- CSV ----------

describe('CSV-injection', () => {
  test('sel berawalan = + - @ tab CR diberi awalan kutip tunggal', () => {
    assert.equal(csvSafeCell('=1+1'), "'=1+1")
    assert.equal(csvSafeCell('+62812'), "'+62812")
    assert.equal(csvSafeCell('-2+3'), "'-2+3")
    assert.equal(csvSafeCell('@SUM(A1)'), "'@SUM(A1)")
    assert.equal(csvSafeCell('\tcmd'), "'\tcmd")
    assert.equal(csvSafeCell('\rcmd'), `"'\rcmd"`)
    assert.equal(csvSafeCell('  =HYPERLINK("http://x")'), `"'  =HYPERLINK(""http://x"")"`)
    assert.equal(csvSafeCell('=cmd|\' /C calc\'!A0'), "'=cmd|' /C calc'!A0")
  })
  test('nilai biasa, kutip, koma, baris baru, angka, null', () => {
    assert.equal(csvSafeCell('Universitas A'), 'Universitas A')
    assert.equal(csvSafeCell('A, B'), '"A, B"')
    assert.equal(csvSafeCell('Kata "kutip"'), '"Kata ""kutip"""')
    assert.equal(csvSafeCell('a\nb'), '"a\nb"')
    assert.equal(csvSafeCell(2026), '2026')
    assert.equal(csvSafeCell(-5), '-5')
    assert.equal(csvSafeCell(null), '')
  })
  test('toCsv: BOM, header anggota (R14: dengan email), CRLF, rumus dinetralkan di SEMUA sel termasuk email', () => {
    const csv = toCsv(MEMBER_CSV_HEADER, [
      ['=Budi', null, 'budi@contoh.test', 'Aktif', 2026],
      ['Ani', 'Univ', '=HYPERLINK("http://jahat.example")@x.test', 'Aktif', 2025],
      ['Cici', 'Univ', '@cici@contoh.test', 'Menunggu', null],
      ['Dodi', 'Univ', '+62@contoh.test', 'Aktif', 2024],
      ['Eko', 'Univ', '-x@contoh.test', 'Aktif', 2024],
      ['Fani', 'Univ', '\tfani@contoh.test', 'Aktif', 2024],
    ])
    const lines = csv.replace(/^﻿/, '').split('\r\n')
    assert.ok(csv.startsWith('﻿nama,institusi,email,status,tahun\r\n'))
    assert.equal(lines[1], "'=Budi,,budi@contoh.test,Aktif,2026")
    assert.equal(lines[2], `Ani,Univ,"'=HYPERLINK(""http://jahat.example"")@x.test",Aktif,2025`)
    assert.equal(lines[3], "Cici,Univ,'@cici@contoh.test,Menunggu,")
    assert.equal(lines[4], "Dodi,Univ,'+62@contoh.test,Aktif,2024")
    assert.equal(lines[5], "Eko,Univ,'-x@contoh.test,Aktif,2024")
    assert.equal(lines[6], "Fani,Univ,'\tfani@contoh.test,Aktif,2024")
    assert.ok(!/nomor_keanggotaan_lama|member_id/.test(csv))
  })
  test('rute ekspor anggota: header MEMBER_CSV_HEADER, tanpa kolom member_id / nomor lama; tetap requireAdminApi + audit', () => {
    assert.deepEqual([...MEMBER_CSV_HEADER], ['nama', 'institusi', 'email', 'status', 'tahun'])
    const src = readFileSync(path.join(ROOT, 'lib', 'admin', 'export-route.ts'), 'utf8')
    const route = src.slice(src.indexOf('export async function membersExportGet'), src.indexOf('export async function participantsExportGet'))
    assert.match(route, /toCsv\(\s*MEMBER_CSV_HEADER,/)
    assert.match(route, /const auth = await requireAdminApi\(req\)\s*\n\s*if \(!auth\.ok\) return auth\.response/)
    assert.doesNotMatch(route, /member_id|nomor_keanggotaan_lama/)
    const members = readFileSync(path.join(ROOT, 'lib', 'members.ts'), 'utf8')
    const fn = members.slice(members.indexOf('export async function exportMembers'))
    assert.match(fn, /SELECT nama, institusi, email, status, tahun_daftar FROM members /, 'exportMembers hanya memilih 5 kolom')
    // Audit: jumlah baris saja, tanpa isi data.
    assert.match(fn, /writeAudit\(db, actor, \{ aksi: 'member\.export', entitas: 'members', detail: `csv \$\{items\.length\} baris` \}\)/)
  })
})

// ---------- XSS ----------

describe('XSS: nilai tampil sebagai teks', () => {
  test('React meng-escape nama berisi HTML (render server tanpa kondisi react-server)', () => {
    const script = `
      import { createElement as h } from 'react'
      import { renderToStaticMarkup } from 'react-dom/server'
      const nama = process.argv[1]
      const html = renderToStaticMarkup(h('table', null, h('tbody', null, h('tr', null, h('th', { scope: 'row' }, nama), h('td', null, nama)))))
      process.stdout.write(html)
    `
    const payload = '<img src=x onerror=alert(1)><script>alert(2)</script>"\''
    const out = execFileSync(process.execPath, ['--input-type=module', '-e', script, payload], { cwd: ROOT, encoding: 'utf8' })
    assert.ok(!out.includes('<script>'), out)
    assert.ok(!out.includes('<img'), out)
    assert.ok(out.includes('&lt;script&gt;alert(2)&lt;/script&gt;'))
  })
  test('tautan eksternal hanya http(s)', () => {
    assert.equal(safeHttpUrl('javascript:alert(1)'), null)
    assert.equal(safeHttpUrl(' JavaScript:alert(1)'), null)
    assert.equal(safeHttpUrl('data:text/html,<b>x</b>'), null)
    assert.equal(safeHttpUrl('//contoh.test/a'), null)
    assert.equal(safeHttpUrl('https://contoh.test/bukti.pdf'), 'https://contoh.test/bukti.pdf')
  })
  test('kode admin tanpa dangerouslySetInnerHTML, alert(), confirm()', () => {
    const files = walk(path.join(ROOT, 'app', 'admin')).filter((f) => /\.(tsx?|css)$/.test(f))
    for (const f of files) {
      const src = readFileSync(f, 'utf8')
      assert.ok(!src.includes('dangerouslySetInnerHTML'), f)
      assert.ok(!/\b(window\.)?(alert|confirm|prompt)\(/.test(src.replace(/alert\(1\)|alert\(2\)/g, '')), f)
      if (src.includes('target="_blank"')) assert.ok(src.includes('rel="noopener noreferrer"'), f)
    }
  })
})

// ---------- akun admin ----------

describe('akun admin', () => {
  test('tidak boleh mengubah akun sendiri (kecuali aktifkan)', () => {
    assert.equal(isSelfOperationBlocked(1, 1, 'deactivate'), true)
    assert.equal(isSelfOperationBlocked(1, 1, 'role'), true)
    assert.equal(isSelfOperationBlocked(1, 1, 'reset'), true)
    assert.equal(isSelfOperationBlocked(1, 1, 'revoke'), true)
    assert.equal(isSelfOperationBlocked(1, 2, 'deactivate'), false)
  })
  test('superadmin aktif terakhir dilindungi', () => {
    const t = { id: 1, peran: 'superadmin' as const, aktif: true }
    assert.equal(removesLastSuperadmin(t, { aktif: false }, [1]), true)
    assert.equal(removesLastSuperadmin(t, { peran: 'pengurus' }, [1]), true)
    assert.equal(removesLastSuperadmin(t, { aktif: false }, [1, 3]), false)
    assert.equal(removesLastSuperadmin({ id: 2, peran: 'pengurus', aktif: true }, { aktif: false }, [1]), false)
    assert.equal(removesLastSuperadmin(t, { peran: 'superadmin' }, [1]), false)
  })
  test('password sementara kuat, unik, 20 karakter', () => {
    const seen = new Set<string>()
    for (let i = 0; i < 50; i++) {
      const pw = generateTemporaryPassword()
      assert.equal(pw.length, 20)
      assert.equal(checkPasswordStrength(pw).ok, true)
      seen.add(pw)
    }
    assert.equal(seen.size, 50)
  })
})

describe('ganti kata sandi sendiri', () => {
  function deps(over: Partial<OwnPasswordDeps> = {}) {
    const saved: Array<{ adminId: number; keep: number; hash: string }> = []
    const d: OwnPasswordDeps = {
      load: async () => ({ hash: 'H(lama-benar-123)', email: 'budi@contoh.test', nama: 'Budi Uji' }),
      verify: async (pw, hash) => hash === `H(${pw})`,
      hash: async (pw) => `H(${pw})`,
      save: async (adminId, keep, hash) => {
        saved.push({ adminId, keep, hash })
      },
      allow: () => true,
      ...over,
    }
    return { d, saved }
  }
  const session = { adminId: 2, sessionId: 77 }
  test('kata sandi lama salah -> ditolak, tidak disimpan', async () => {
    const { d, saved } = deps()
    const r = await changeOwnPasswordFlow(d, session, { lama: 'salah', baru: 'Kopi-Pagi-Hujan-27', konfirmasi: 'Kopi-Pagi-Hujan-27' })
    assert.equal(r.status, 'error')
    assert.ok(r.fieldErrors?.lama)
    assert.equal(saved.length, 0)
  })
  test('kata sandi baru lemah / memuat nama -> ditolak', async () => {
    const { d, saved } = deps()
    for (const baru of ['password123', 'pendek', 'budiuji-rahasia-99']) {
      const r = await changeOwnPasswordFlow(d, session, { lama: 'lama-benar-123', baru, konfirmasi: baru })
      assert.equal(r.status, 'error', baru)
    }
    assert.equal(saved.length, 0)
  })
  test('sukses: hash baru disimpan, sesi sekarang dipertahankan; nilai tidak dikembalikan', async () => {
    const { d, saved } = deps()
    const r = await changeOwnPasswordFlow(d, session, { lama: 'lama-benar-123', baru: 'Kopi-Pagi-Hujan-27', konfirmasi: 'Kopi-Pagi-Hujan-27' })
    assert.equal(r.status, 'ok')
    assert.deepEqual(saved, [{ adminId: 2, keep: 77, hash: 'H(Kopi-Pagi-Hujan-27)' }])
    assert.ok(!JSON.stringify(r).includes('Kopi'))
  })
  test('batas percobaan', async () => {
    const { d } = deps({ allow: () => false })
    const r = await changeOwnPasswordFlow(d, session, { lama: 'lama-benar-123', baru: 'Kopi-Pagi-Hujan-27', konfirmasi: 'Kopi-Pagi-Hujan-27' })
    assert.equal(r.message, failMessage('rate_limited'))
  })
})

function walk(dir: string): string[] {
  const out: string[] = []
  for (const name of readdirSync(dir)) {
    const p = path.join(dir, name)
    if (statSync(p).isDirectory()) out.push(...walk(p))
    else out.push(p)
  }
  return out
}

describe('tema admin (R11)', () => {
  // Menjalankan skrip tema dengan <html> & localStorage tiruan.
  function runScript(storage: { getItem(k: string): string | null }): string | undefined {
    const attrs: Record<string, string> = {}
    const documentElement = { setAttribute: (k: string, v: string) => (attrs[k] = v) }
    new Function('document', 'localStorage', ADMIN_THEME_SCRIPT)({ documentElement }, storage)
    return attrs['data-theme']
  }

  test('default TERANG; hanya "dark"/"light" tersimpan yang dipakai; penyimpanan galat -> terang', () => {
    assert.equal(ADMIN_THEME_DEFAULT, 'light')
    assert.equal(runScript({ getItem: () => null }), 'light')
    assert.equal(runScript({ getItem: (k) => (k === ADMIN_THEME_KEY ? 'dark' : null) }), 'dark')
    assert.equal(runScript({ getItem: () => 'ungu' }), 'light')
    assert.equal(
      runScript({
        getItem: () => {
          throw new Error('diblokir')
        },
      }),
      'light',
    )
    // Di Node tanpa localStorage: terang.
    assert.equal(readStoredTheme(), 'light')
  })

  test('public/admin-theme.js = ADMIN_THEME_SCRIPT, tanpa prefers-color-scheme', () => {
    const file = readFileSync(path.join(ROOT, 'public', ADMIN_THEME_SRC.replace(/^\//, '')), 'utf8')
    assert.ok(file.includes(ADMIN_THEME_SCRIPT))
    assert.ok(!/prefers-color-scheme/.test(file + readFileSync(path.join(ROOT, 'app', 'admin', 'admin.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')))
  })
})

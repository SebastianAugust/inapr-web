// Tes unit autentikasi admin (R6) tanpa MySQL: hash, sesi, login, CSRF, keputusan proxy.
// Logika login/sesi diuji terhadap AuthStore MEMORI yang meniru semantik store MySQL (lib/auth/store-mysql.ts).
// Perilaku yang sama terhadap MySQL sungguhan ada di scripts/test-auth.mjs (TIDAK DIJALANKAN tanpa DB).
import { describe, test } from 'node:test'
import assert from 'node:assert/strict'

import {
  ADMIN_RESPONSE_HEADERS,
  isSessionTokenFormat,
  LOCK_DURATION_MS,
  LOGIN_FAILED_MESSAGE,
  SESSION_ABSOLUTE_MS,
  SESSION_IDLE_MS,
  sessionCookieName,
} from '../lib/auth/constants.ts'
import {
  checkPasswordStrength,
  hashPassword,
  needsRehash,
  parseHash,
  SCRYPT_PARAMS,
  verifyPassword,
} from '../lib/auth/password.ts'
import {
  changePassword,
  cleanupExpiredSessions,
  createSession,
  generateSessionToken,
  hashSessionToken,
  hasRole,
  idleExpiry,
  revokeSession,
  serializeSessionCookie,
  sessionCookieOptions,
  shouldTouch,
  validateSession,
} from '../lib/auth/session.ts'
import { attemptLogin } from '../lib/auth/login.ts'
import { decideAdminAccess, isSameOriginRequest } from '../lib/auth/request-guard.ts'
import type { AdminAuthRow, AuthAudit, AuthStore, NewSession, SessionRow } from '../lib/auth/store.ts'
import { adminError, adminJson } from '../lib/auth/admin-http.ts'

// ---------- store memori ----------

type MemSession = NewSession & { id: number }

class MemoryStore implements AuthStore {
  admins = new Map<number, AdminAuthRow>()
  sessions = new Map<number, MemSession>()
  audits: AuthAudit[] = []
  private seq = 1

  addAdmin(a: Partial<AdminAuthRow> & { email: string; kataSandiHash: string }): AdminAuthRow {
    const row: AdminAuthRow = {
      id: this.admins.size + 1,
      nama: 'Admin Uji',
      peran: 'pengurus',
      aktif: true,
      gagalLogin: 0,
      terkunciSampai: null,
      ...a,
    }
    this.admins.set(row.id, row)
    return row
  }
  async findAdminByEmail(email: string) {
    for (const a of this.admins.values()) if (a.email === email) return { ...a }
    return null
  }
  async registerFailure(adminId: number, threshold: number, lockUntil: Date) {
    const a = this.admins.get(adminId)!
    if (a.gagalLogin + 1 >= threshold) {
      a.terkunciSampai = lockUntil
      a.gagalLogin = 0
      return true
    }
    a.gagalLogin += 1
    return false
  }
  async registerSuccess(adminId: number, _now: Date, newHash?: string) {
    const a = this.admins.get(adminId)!
    a.gagalLogin = 0
    a.terkunciSampai = null
    if (newHash) a.kataSandiHash = newHash
  }
  async createSession(s: NewSession) {
    for (const x of this.sessions.values()) if (x.tokenHash === s.tokenHash) throw new Error('duplicate')
    const id = this.seq++
    this.sessions.set(id, { ...s, id })
  }
  async findSession(tokenHash: string): Promise<SessionRow | null> {
    for (const s of this.sessions.values()) {
      if (s.tokenHash !== tokenHash) continue
      const a = this.admins.get(s.adminId)!
      return {
        sessionId: s.id,
        adminId: s.adminId,
        kedaluwarsa: s.kedaluwarsa,
        dibuat: s.dibuat,
        nama: a.nama,
        email: a.email,
        peran: a.peran,
        aktif: a.aktif,
      }
    }
    return null
  }
  touches = 0
  async touchSession(id: number, k: Date) {
    this.touches++
    this.sessions.get(id)!.kedaluwarsa = k
  }
  async deleteSession(tokenHash: string) {
    for (const [id, s] of this.sessions) if (s.tokenHash === tokenHash) return this.sessions.delete(id) ? 1 : 0
    return 0
  }
  async deleteSessionById(id: number) {
    return this.sessions.delete(id) ? 1 : 0
  }
  async deleteSessionsOfAdmin(adminId: number) {
    let n = 0
    for (const [id, s] of this.sessions) if (s.adminId === adminId && this.sessions.delete(id)) n++
    return n
  }
  async deleteExpiredSessions(now: Date) {
    let n = 0
    for (const [id, s] of this.sessions) if (s.kedaluwarsa <= now && this.sessions.delete(id)) n++
    return n
  }
  async setPasswordHash(adminId: number, hash: string) {
    const a = this.admins.get(adminId)!
    a.kataSandiHash = hash
    a.gagalLogin = 0
    a.terkunciSampai = null
    await this.deleteSessionsOfAdmin(adminId)
  }
  async audit(e: AuthAudit) {
    this.audits.push(e)
  }
}

const PASSWORD = 'Kuda-Laut-Berenang-47'
let sharedHash: Promise<string> | null = null
const goodHash = () => (sharedHash ??= hashPassword(PASSWORD))

async function setup(extra: Partial<AdminAuthRow> = {}) {
  const store = new MemoryStore()
  const admin = store.addAdmin({ email: 'admin@contoh.test', kataSandiHash: await goodHash(), ...extra })
  return { store, admin }
}

const hdr = (h: Record<string, string>) => new Headers(h)

// ---------- password ----------

describe('password (scrypt)', () => {
  test('hash berformat scrypt$N$r$p$salt$hash, salt acak, verifikasi benar/salah', async () => {
    const h1 = await hashPassword(PASSWORD)
    const h2 = await hashPassword(PASSWORD)
    assert.match(h1, /^scrypt\$32768\$8\$1\$[A-Za-z0-9+/]{22}\$[A-Za-z0-9+/]{43}$/)
    assert.notEqual(h1, h2, 'salt acak -> hash berbeda')
    assert.equal(await verifyPassword(PASSWORD, h1), true)
    assert.equal(await verifyPassword(PASSWORD + 'x', h1), false)
    assert.equal(await verifyPassword('', h1), false)
    assert.ok(!h1.includes(PASSWORD))
  })

  test('format rusak / parameter liar -> false tanpa melempar; needsRehash', async () => {
    const h = await goodHash()
    assert.equal(await verifyPassword(PASSWORD, 'plain-text-password'), false)
    assert.equal(await verifyPassword(PASSWORD, h.replace('scrypt$32768', 'scrypt$1048576')), false)
    assert.equal(await verifyPassword(PASSWORD, h.replace('$8$1$', '$999$1$')), false)
    assert.equal(parseHash('scrypt$1000$8$1$AAAA$BBBB'), null)
    assert.equal(needsRehash(h), false)
    assert.equal(needsRehash('scrypt$16384$8$1$' + h.split('$')[4] + '$' + h.split('$')[5]), true)
    assert.equal(needsRehash('$2b$10$bcrypt-lama'), true)
    assert.deepEqual(SCRYPT_PARAMS, { N: 32768, r: 8, p: 1 })
  })

  test('hash lama (N=2^14) tetap bisa diverifikasi lalu di-rehash saat login', async () => {
    const { scryptSync, randomBytes } = await import('node:crypto')
    const salt = randomBytes(16)
    const key = scryptSync(PASSWORD.normalize('NFKC'), salt, 32, { N: 16384, r: 8, p: 1 })
    const old = `scrypt$16384$8$1$${salt.toString('base64').replace(/=+$/, '')}$${key.toString('base64').replace(/=+$/, '')}`
    assert.equal(await verifyPassword(PASSWORD, old), true)
    const { store, admin } = await setup({ kataSandiHash: old })
    const r = await attemptLogin(store, { email: admin.email, password: PASSWORD })
    assert.equal(r.ok, true)
    assert.equal(needsRehash(store.admins.get(admin.id)!.kataSandiHash), false)
  })

  test('tolak password lemah', () => {
    const weak = [
      'pendek123',
      'abcdefghijk',
      'password1234',
      'Password12345',
      'administrator',
      'qwerty123456',
      'aaaaaaaaaaaaaa',
      'abababababab',
      'Indonesia2026',
      'katasandi1234',
    ]
    for (const p of weak) assert.equal(checkPasswordStrength(p).ok, false, p)
    assert.equal(checkPasswordStrength('budisantoso-rahasia!', { email: 'budisantoso@contoh.test' }).ok, false)
    assert.equal(checkPasswordStrength('Santoso#Ungu#Jalan', { nama: 'Budi Santoso' }).ok, false)
    assert.equal(checkPasswordStrength(PASSWORD, { email: 'admin@contoh.test', nama: 'Admin Uji' }).ok, true)
    assert.equal(checkPasswordStrength('x'.repeat(300)).ok, false)
  })
})

// ---------- token & cookie ----------

describe('token & cookie sesi', () => {
  test('token 32 byte acak base64url (43 karakter), unik; DB menyimpan SHA-256', () => {
    const set = new Set<string>()
    for (let i = 0; i < 200; i++) {
      const t = generateSessionToken()
      assert.equal(isSessionTokenFormat(t), true)
      assert.equal(Buffer.from(t, 'base64url').length, 32)
      set.add(t)
    }
    assert.equal(set.size, 200)
    const t = generateSessionToken()
    assert.match(hashSessionToken(t), /^[0-9a-f]{64}$/)
    assert.notEqual(hashSessionToken(t), t)
    assert.equal(isSessionTokenFormat('pendek'), false)
    assert.equal(isSessionTokenFormat("' OR 1=1 --".padEnd(43, 'a')), false)
  })

  test('cookie: HttpOnly, SameSite=Strict, Path=/; Secure + __Host- hanya produksi', () => {
    const exp = new Date('2026-12-10T00:00:00Z')
    const prod = sessionCookieOptions(exp, true)
    assert.deepEqual(prod, { httpOnly: true, secure: true, sameSite: 'strict', path: '/', expires: exp })
    assert.equal(sessionCookieOptions(exp, false).secure, false)
    assert.equal(sessionCookieName(true), '__Host-inapr_admin')
    assert.equal(sessionCookieName(false), 'inapr_admin')
    const sc = serializeSessionCookie('abc', exp, true)
    assert.match(sc, /^__Host-inapr_admin=abc; /)
    for (const flag of ['HttpOnly', 'SameSite=Strict', 'Secure', 'Path=/']) assert.ok(sc.includes(flag), flag)
    assert.ok(!sc.includes('Domain='), '__Host- tanpa Domain')
    assert.ok(!serializeSessionCookie('abc', exp, false).includes('Secure'))
  })
})

// ---------- sesi ----------

describe('sesi (store memori)', () => {
  const T0 = new Date('2026-12-01T00:00:00Z')
  const at = (ms: number) => new Date(T0.getTime() + ms)
  const MIN = 60_000
  const HOUR = 60 * MIN

  test('token acak / tidak ada / salah format -> null', async () => {
    const { store, admin } = await setup()
    await createSession(store, admin.id, { now: T0 })
    assert.equal(await validateSession(store, undefined, T0), null)
    assert.equal(await validateSession(store, '', T0), null)
    assert.equal(await validateSession(store, generateSessionToken(), T0), null)
    assert.equal(await validateSession(store, 'x'.repeat(500), T0), null)
  })

  test('menganggur > 8 jam ditolak & dihapus; aktivitas menggeser kedaluwarsa (throttle 5 menit)', async () => {
    const { store, admin } = await setup()
    const { token, expires } = await createSession(store, admin.id, { now: T0 })
    assert.equal(expires.getTime(), T0.getTime() + SESSION_ABSOLUTE_MS, 'cookie Expires = batas mutlak')
    const ok = await validateSession(store, token, at(1 * MIN))
    assert.equal(ok?.adminId, admin.id)
    assert.equal(store.touches, 0, 'perpanjangan < 5 menit tidak ditulis')
    await validateSession(store, token, at(6 * HOUR))
    assert.equal(store.touches, 1)
    assert.ok(await validateSession(store, token, at(13 * HOUR)), 'masih hidup karena digeser pada jam ke-6')
    assert.equal(await validateSession(store, token, at(13 * HOUR + SESSION_IDLE_MS + 1)), null)
    assert.equal(store.sessions.size, 0, 'sesi kedaluwarsa dihapus')
  })

  test('batas mutlak 7 hari walau selalu aktif', async () => {
    const { store, admin } = await setup()
    const { token } = await createSession(store, admin.id, { now: T0 })
    for (let h = 4; h < 7 * 24; h += 4) assert.ok(await validateSession(store, token, at(h * HOUR)), `jam ${h}`)
    assert.equal(idleExpiry(at(7 * 24 * HOUR - HOUR), T0).getTime(), T0.getTime() + SESSION_ABSOLUTE_MS)
    assert.equal(await validateSession(store, token, at(SESSION_ABSOLUTE_MS)), null)
    assert.equal(shouldTouch(at(MIN), T0, idleExpiry(T0, T0)), false)
  })

  test('akun nonaktif -> sesi ditolak; logout mencabut; ganti password mencabut semua', async () => {
    const { store, admin } = await setup()
    const a = await createSession(store, admin.id, { now: T0 })
    const b = await createSession(store, admin.id, { now: T0 })
    assert.equal(await revokeSession(store, a.token), true)
    assert.equal(await validateSession(store, a.token, T0), null, 'logout mencabut sesi')
    assert.ok(await validateSession(store, b.token, T0))
    await changePassword(store, admin.id, await hashPassword('Sandi-Baru-Yang-Panjang-9'))
    assert.equal(await validateSession(store, b.token, T0), null, 'ganti password mencabut semua sesi')
    const c = await createSession(store, admin.id, { now: T0 })
    store.admins.get(admin.id)!.aktif = false
    assert.equal(await validateSession(store, c.token, T0), null)
  })

  test('pembersihan sesi kedaluwarsa', async () => {
    const { store, admin } = await setup()
    await createSession(store, admin.id, { now: T0 })
    const fresh = await createSession(store, admin.id, { now: at(9 * HOUR) })
    assert.equal(await cleanupExpiredSessions(store, at(9 * HOUR)), 1)
    assert.ok(await validateSession(store, fresh.token, at(9 * HOUR)))
  })

  test('peran: superadmin mencakup pengurus', () => {
    assert.equal(hasRole({ peran: 'superadmin' }, 'pengurus'), true)
    assert.equal(hasRole({ peran: 'pengurus' }, 'superadmin'), false)
  })
})

// ---------- login ----------

describe('login (store memori)', () => {
  test('sukses: sesi baru, gagal_login direset, audit tanpa password', async () => {
    const { store, admin } = await setup({ gagalLogin: 3 })
    const r = await attemptLogin(store, { email: '  ADMIN@contoh.test ', password: PASSWORD }, { ip: '203.0.113.9' })
    assert.equal(r.ok, true)
    if (!r.ok) return
    assert.deepEqual(r.admin, { id: admin.id, nama: 'Admin Uji', peran: 'pengurus' })
    assert.ok(await validateSession(store, r.token))
    assert.equal(store.admins.get(admin.id)!.gagalLogin, 0)
    const last = store.audits.at(-1)!
    assert.equal(last.aksi, 'login_sukses')
    assert.ok(!JSON.stringify(store.audits).includes(PASSWORD))
    assert.ok(!JSON.stringify(store.audits).includes(r.token))
  })

  test('sesi baru tiap login; token lama dari cookie dicabut (anti session fixation)', async () => {
    const { store, admin } = await setup()
    const first = await attemptLogin(store, { email: admin.email, password: PASSWORD })
    assert.ok(first.ok)
    if (!first.ok) return
    const second = await attemptLogin(store, { email: admin.email, password: PASSWORD }, { previousToken: first.token })
    assert.ok(second.ok)
    if (!second.ok) return
    assert.notEqual(second.token, first.token)
    assert.equal(await validateSession(store, first.token), null)
    assert.ok(await validateSession(store, second.token))
  })

  test('gagal: email tak ada / password salah / terkunci / nonaktif -> jawaban HTTP identik', async () => {
    const { store, admin } = await setup()
    const inactive = store.addAdmin({ email: 'nonaktif@contoh.test', kataSandiHash: await goodHash(), aktif: false })
    const locked = store.addAdmin({
      email: 'terkunci@contoh.test',
      kataSandiHash: await goodHash(),
      terkunciSampai: new Date(Date.now() + 60_000),
    })
    const cases = [
      ['tidak.ada@contoh.test', PASSWORD, 'unknown_email'],
      [admin.email, 'Salah-Sandi-1234', 'wrong_password'],
      [locked.email, PASSWORD, 'locked'],
      [inactive.email, PASSWORD, 'inactive'],
    ] as const
    const bodies: string[] = []
    for (const [email, password, reason] of cases) {
      const r = await attemptLogin(store, { email, password })
      assert.deepEqual(r, { ok: false, reason })
      // Lapisan HTTP (lib/auth/routes.ts) memetakan SEMUA kegagalan ke respons ini.
      const res = adminError(401, LOGIN_FAILED_MESSAGE)
      bodies.push(`${res.status}|${await res.text()}`)
    }
    assert.equal(new Set(bodies).size, 1)
    assert.equal(store.sessions.size, 0)
    const auditText = JSON.stringify(store.audits)
    assert.ok(!auditText.includes('tidak.ada@contoh.test'), 'email tak dikenal tidak dicatat')
    assert.ok(!auditText.includes(PASSWORD))
  })

  test('waktu verifikasi email tak ada ~ password salah (hash dummy)', async () => {
    const { store, admin } = await setup()
    await attemptLogin(store, { email: 'pemanasan@contoh.test', password: 'x' }) // buat hash dummy
    const time = async (email: string) => {
      const s = performance.now()
      await attemptLogin(store, { email, password: 'Salah-Sandi-1234' })
      return performance.now() - s
    }
    let unknown = 0
    let wrong = 0
    for (let i = 0; i < 3; i++) {
      unknown += await time('tidak.ada@contoh.test')
      wrong += await time(admin.email)
      store.admins.get(admin.id)!.gagalLogin = 0
    }
    const ratio = unknown / wrong
    assert.ok(ratio > 0.5 && ratio < 2, `rasio ${ratio.toFixed(2)}`)
  })

  test('5 kali gagal -> dikunci 15 menit (password benar pun ditolak), lalu bisa masuk', async () => {
    const { store, admin } = await setup()
    const now = new Date('2026-12-01T10:00:00Z')
    for (let i = 1; i <= 5; i++) {
      const r = await attemptLogin(store, { email: admin.email, password: `Salah-Sandi-${i}xyz` }, { now })
      assert.equal(r.ok, false)
    }
    const row = store.admins.get(admin.id)!
    assert.equal(row.terkunciSampai?.getTime(), now.getTime() + LOCK_DURATION_MS)
    assert.ok(store.audits.some((a) => a.aksi === 'akun_dikunci'))
    const during = await attemptLogin(store, { email: admin.email, password: PASSWORD }, { now: new Date(now.getTime() + 60_000) })
    assert.deepEqual(during, { ok: false, reason: 'locked' })
    assert.equal(row.terkunciSampai?.getTime(), now.getTime() + LOCK_DURATION_MS, 'percobaan saat terkunci tidak memperpanjang')
    const after = await attemptLogin(store, { email: admin.email, password: PASSWORD }, { now: new Date(now.getTime() + LOCK_DURATION_MS + 1000) })
    assert.equal(after.ok, true)
    assert.equal(row.terkunciSampai, null)
  })
})

// ---------- CSRF & proxy ----------

describe('CSRF (Origin / Sec-Fetch-Site) & keputusan proxy', () => {
  const host = 'admin.contoh.test'
  test('isSameOriginRequest', () => {
    assert.equal(isSameOriginRequest(hdr({ host, origin: `https://${host}` }), ''), true)
    assert.equal(isSameOriginRequest(hdr({ host, origin: `https://${host}`, 'sec-fetch-site': 'same-origin' }), ''), true)
    assert.equal(isSameOriginRequest(hdr({ host, origin: 'https://jahat.example' }), ''), false)
    assert.equal(isSameOriginRequest(hdr({ host, origin: `https://${host}`, 'sec-fetch-site': 'cross-site' }), ''), false)
    assert.equal(isSameOriginRequest(hdr({ host, origin: `https://${host}`, 'sec-fetch-site': 'same-site' }), ''), false)
    assert.equal(isSameOriginRequest(hdr({ host, 'sec-fetch-site': 'none' }), ''), false)
    assert.equal(isSameOriginRequest(hdr({ host, origin: 'null' }), ''), false)
    assert.equal(isSameOriginRequest(hdr({ host }), ''), false, 'tanpa kedua header ditolak')
    assert.equal(isSameOriginRequest(hdr({ host, 'sec-fetch-site': 'same-origin' }), ''), true)
    assert.equal(isSameOriginRequest(hdr({ host: 'localhost:3000', origin: 'https://inapr.org' }), 'https://inapr.org'), true)
  })

  const decide = (method: string, pathname: string, cookieValue?: string, h: Record<string, string> = {}) =>
    decideAdminAccess({ method, pathname, cookieValue, headers: hdr({ host, ...h }), appOrigin: '' })
  const sameOrigin = { origin: `https://${host}` }
  const token = generateSessionToken()

  test('/admin tanpa sesi -> redirect /admin/login; /api/admin/* tanpa sesi -> 401', () => {
    assert.deepEqual(decide('GET', '/admin'), { action: 'redirect', location: '/admin/login' })
    assert.deepEqual(decide('GET', '/admin/anggota/5'), { action: 'redirect', location: '/admin/login' })
    assert.deepEqual(decide('GET', '/admin', 'token-palsu'), { action: 'redirect', location: '/admin/login' })
    assert.deepEqual(decide('GET', '/api/admin/me'), { action: 'json', status: 401, error: 'belum masuk' })
    assert.deepEqual(decide('POST', '/api/admin/logout', undefined, sameOrigin), { action: 'json', status: 401, error: 'belum masuk' })
    assert.deepEqual(decide('GET', '/admin/login'), { action: 'next' })
    assert.deepEqual(decide('GET', '/admin/login/'), { action: 'next' })
    assert.deepEqual(decide('POST', '/api/admin/login', undefined, sameOrigin), { action: 'next' })
    assert.deepEqual(decide('GET', '/admin', token), { action: 'next' }, 'cookie berformat benar lolos proxy (diverifikasi requireAdmin)')
    assert.deepEqual(decide('GET', '/administrasi'), { action: 'next' }, 'bukan rute admin')
  })

  test('mutasi dengan Origin asing -> 403 (termasuk login & dengan cookie)', () => {
    const forbidden = { action: 'json', status: 403, error: 'asal permintaan tidak diizinkan' }
    assert.deepEqual(decide('POST', '/api/admin/login', undefined, { origin: 'https://jahat.example' }), forbidden)
    assert.deepEqual(decide('POST', '/api/admin/logout', token, { origin: 'https://jahat.example' }), forbidden)
    assert.deepEqual(decide('DELETE', '/api/admin/anggota/1', token, {}), forbidden)
    assert.deepEqual(decide('POST', '/admin', token, { origin: `https://${host}`, 'sec-fetch-site': 'cross-site' }), forbidden)
    assert.deepEqual(decide('PATCH', '/api/admin/anggota/1', token, sameOrigin), { action: 'next' })
  })

  test('header admin: no-store, noindex/nofollow, tidak boleh di-frame', async () => {
    assert.equal(ADMIN_RESPONSE_HEADERS['Cache-Control'], 'no-store')
    const res = adminJson({ ok: true })
    assert.equal(res.headers.get('cache-control'), 'no-store')
    assert.equal(res.headers.get('x-robots-tag'), 'noindex, nofollow')
    assert.equal(res.headers.get('x-frame-options'), 'DENY')
    assert.equal(res.headers.get('content-security-policy'), "frame-ancestors 'none'")
    assert.equal(res.headers.get('content-type'), 'application/json; charset=utf-8')
  })
})

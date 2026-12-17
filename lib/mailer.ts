import 'server-only'
import nodemailer from 'nodemailer'
import { headerSafe } from './mail-templates.ts'

/**
 * Pengiriman email (R15). SMTP nyata lewat nodemailer bila SMTP_HOST diatur; bila tidak, NOOP yang hanya mencatat
 * "email dilewati" beserta jenisnya — TANPA alamat, nama, atau isi.
 *
 * Variabel lingkungan (nilai hanya di hosting, tidak di repo):
 *   SMTP_HOST, SMTP_PORT (bawaan 465 bila SMTP_SECURE, selain itu 587), SMTP_SECURE (true = TLS langsung/465),
 *   SMTP_USER, SMTP_PASSWORD (berpasangan; boleh kosong keduanya), MAIL_FROM (wajib bila SMTP_HOST diisi),
 *   MAIL_REPLY_TO (opsional).
 * Tanpa SMTP_SECURE, STARTTLS DIWAJIBKAN (requireTLS) kecuali host loopback (server SMTP tiruan di tes).
 *
 * Log hanya memuat jenis email dan kode galat singkat; tidak pernah alamat, nama, subjek, isi, atau pesan galat mentah
 * (pesan galat SMTP bisa memuat alamat penerima).
 */

export type MailRecipient = { nama: string; email: string | null }

export type MailResult = { sent: boolean; skipped?: boolean; queued?: boolean }

/** Notifikasi yang dipicu aksi admin. Implementasi produksi: lib/email-outbox.ts (antrean + kirim). */
export interface Mailer {
  sendMemberApproved(to: MailRecipient, data: { member_id: string }): Promise<MailResult>
  sendMemberRejected(to: MailRecipient, data: { alasan: string | null }): Promise<MailResult>
}

// ---------- konfigurasi ----------

export type SmtpConfig = {
  host: string
  port: number
  secure: boolean
  requireTLS: boolean
  user: string | null
  password: string | null
  from: string
  replyTo: string | null
}

export type SmtpConfigResult = { ok: true; config: SmtpConfig } | { ok: false; reason: 'not_configured' | 'invalid'; field?: string }

type Env = Record<string, string | undefined>

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1', '[::1]'])

/** Alamat email tunggal yang aman untuk amplop/header: tanpa spasi, kontrol, koma, titik koma, kurung siku/sudut, kutip. */
const ADDRESS_RE = /^[^\s@<>()[\]\\,;:"\u0000-\u001f\u007f]{1,64}@[^\s@<>()[\]\\,;:"\u0000-\u001f\u007f]{1,189}\.[A-Za-z0-9-]{2,63}$/

export function isSafeAddress(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 254 && ADDRESS_RE.test(value)
}

/** MAIL_FROM / MAIL_REPLY_TO: "alamat" atau "Nama <alamat>" (nama tanpa CR/LF, kutip, kurung sudut). */
export function isSafeMailbox(value: string): boolean {
  if (/[\r\n]/.test(value)) return false
  const m = /^([^<>"\r\n]{0,100})<([^<>]+)>$/.exec(value.trim())
  if (m) return isSafeAddress(m[2].trim())
  return isSafeAddress(value.trim())
}

function bool(v: string | undefined): boolean | null {
  const s = v?.trim().toLowerCase()
  if (!s) return null
  if (['1', 'true', 'yes', 'ya'].includes(s)) return true
  if (['0', 'false', 'no', 'tidak'].includes(s)) return false
  return null
}

export function smtpConfigFromEnv(env: Env = process.env): SmtpConfigResult {
  const host = env.SMTP_HOST?.trim() ?? ''
  if (!host) return { ok: false, reason: 'not_configured' }
  if (/[\s/\\@]/.test(host) || host.length > 253) return { ok: false, reason: 'invalid', field: 'SMTP_HOST' }
  const secureRaw = env.SMTP_SECURE?.trim() ? bool(env.SMTP_SECURE) : null
  if (env.SMTP_SECURE?.trim() && secureRaw === null) return { ok: false, reason: 'invalid', field: 'SMTP_SECURE' }
  const portRaw = env.SMTP_PORT?.trim()
  const port = portRaw ? Number(portRaw) : secureRaw ? 465 : 587
  if (!Number.isInteger(port) || port < 1 || port > 65535) return { ok: false, reason: 'invalid', field: 'SMTP_PORT' }
  const secure = secureRaw ?? port === 465
  const user = env.SMTP_USER?.trim() || null
  const password = env.SMTP_PASSWORD || null
  if ((user === null) !== (password === null)) return { ok: false, reason: 'invalid', field: 'SMTP_USER/SMTP_PASSWORD' }
  const from = env.MAIL_FROM?.trim() ?? ''
  if (!from || !isSafeMailbox(from)) return { ok: false, reason: 'invalid', field: 'MAIL_FROM' }
  const replyTo = env.MAIL_REPLY_TO?.trim() || null
  if (replyTo && !isSafeMailbox(replyTo)) return { ok: false, reason: 'invalid', field: 'MAIL_REPLY_TO' }
  return {
    ok: true,
    config: { host, port, secure, requireTLS: !secure && !LOOPBACK.has(host.toLowerCase()), user, password, from, replyTo },
  }
}

const warned = new Set<string>()
function warnConfigOnce(field: string): void {
  if (warned.has(field)) return
  warned.add(field)
  // Hanya NAMA variabel; nilai tidak pernah dicetak.
  console.error('[mailer] konfigurasi SMTP tidak valid; email tidak dikirim. Periksa variabel:', field)
}

/** Konfigurasi aktif atau null (tidak diatur / tidak valid — yang tidak valid dicatat sekali, nama variabel saja). */
export function activeSmtpConfig(env: Env = process.env): SmtpConfig | null {
  const r = smtpConfigFromEnv(env)
  if (r.ok) return r.config
  if (r.reason === 'invalid') warnConfigOnce(r.field ?? 'SMTP_*')
  return null
}

export function isMailConfigured(env: Env = process.env): boolean {
  return activeSmtpConfig(env) !== null
}

// ---------- kirim ----------

export type OutgoingMail = { to: string; subject: string; text: string; html?: string | null }
export type SendResult = { ok: true } | { ok: false; galat: string }

/**
 * Kode galat singkat TANPA data pribadi: kode nodemailer/Node (mis. ECONNECTION, EAUTH, EENVELOPE, ETIMEDOUT)
 * + kode respons SMTP 3 digit bila ada. Pesan galat mentah tidak pernah dipakai.
 */
export function mailErrorCode(err: unknown): string {
  const e = err as { code?: unknown; responseCode?: unknown }
  const code = typeof e?.code === 'string' && /^[A-Z][A-Z0-9_]{1,30}$/.test(e.code) ? e.code : 'EUNKNOWN'
  const rc = typeof e?.responseCode === 'number' && e.responseCode >= 200 && e.responseCode <= 599 ? ` ${e.responseCode}` : ''
  return `${code}${rc}`
}

type TransportCache = { __inaprMailTransport?: { key: string; transport: ReturnType<typeof nodemailer.createTransport> } }
const gt = globalThis as typeof globalThis & TransportCache

function transportFor(c: SmtpConfig) {
  const key = JSON.stringify([c.host, c.port, c.secure, c.requireTLS, c.user, c.password])
  if (gt.__inaprMailTransport?.key === key) return gt.__inaprMailTransport.transport
  const transport = nodemailer.createTransport({
    host: c.host,
    port: c.port,
    secure: c.secure,
    requireTLS: c.requireTLS,
    auth: c.user && c.password ? { user: c.user, pass: c.password } : undefined,
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 20_000,
    disableFileAccess: true,
    disableUrlAccess: true,
    logger: false,
    debug: false,
  })
  gt.__inaprMailTransport = { key, transport }
  return transport
}

/** Satu email ke satu alamat. Tidak pernah melempar. `config` null -> { ok:false, galat:'ENOTCONFIGURED' }. */
export async function sendMail(msg: OutgoingMail, config: SmtpConfig | null = activeSmtpConfig()): Promise<SendResult> {
  if (!config) return { ok: false, galat: 'ENOTCONFIGURED' }
  const to = typeof msg.to === 'string' ? msg.to.trim() : ''
  if (!isSafeAddress(to)) return { ok: false, galat: 'EADDRESS' }
  try {
    await transportFor(config).sendMail({
      from: config.from,
      to,
      replyTo: config.replyTo ?? undefined,
      subject: headerSafe(msg.subject),
      text: msg.text,
      html: msg.html ?? undefined,
      headers: { 'Auto-Submitted': 'auto-generated' },
      disableFileAccess: true,
      disableUrlAccess: true,
    })
    return { ok: true }
  } catch (err) {
    return { ok: false, galat: mailErrorCode(err) }
  }
}

// ---------- log & NOOP ----------

/** Log mailer tanpa data pribadi: jenis + hasil + kode galat. */
export function logMail(event: string, info: { jenis: string; galat?: string; id?: number }): void {
  const line = { jenis: info.jenis, ...(info.id !== undefined ? { id: info.id } : {}), ...(info.galat ? { galat: info.galat } : {}) }
  if (info.galat) console.error('[mailer]', event, line)
  else console.info('[mailer]', event, line)
}

export function skipMail(jenis: string): Promise<MailResult> {
  logMail('email dilewati (SMTP belum dikonfigurasi)', { jenis })
  return Promise.resolve({ sent: false, skipped: true })
}

export const noopMailer: Mailer = {
  sendMemberApproved: () => skipMail('member_approved'),
  sendMemberRejected: () => skipMail('member_rejected'),
}

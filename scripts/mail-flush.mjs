#!/usr/bin/env node
/**
 * Kirim ulang antrean email + retensi (R15). Cocok dipanggil cron hosting, mis. tiap 10 menit:
 *
 *   npm run mail:flush
 *
 * - Mengirim baris email_outbox berstatus pending/failed (percobaan < 10), paling banyak 50 per jalan
 *   (MAIL_FLUSH_LIMIT untuk mengubah, maks. 500).
 * - Retensi: menghapus email TERKIRIM yang lebih tua dari 30 hari, dan token reset kata sandi lama (> 1 hari).
 * - Tanpa SMTP_HOST: tidak mengirim apa pun (retensi tetap jalan).
 * - Output hanya angka; tidak pernah alamat, isi, atau rahasia. Kode keluar 1 bila DB gagal.
 * Butuh --conditions=react-server (lib/* memakai `server-only`); sudah diatur di package.json.
 */
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
for (const name of ['.env.local', '.env']) {
  const file = path.join(ROOT, name)
  if (existsSync(file)) process.loadEnvFile(file) // tidak menimpa variabel yang sudah ada
}

const { flushOutbox } = await import('../lib/email-outbox.ts')
const { purgeOldResetTokens } = await import('../lib/auth/password-reset.ts')
const { closePool } = await import('../lib/db.ts')

const limit = Number(process.env.MAIL_FLUSH_LIMIT || 50)
let code = 0
try {
  const r = await flushOutbox({ limit: Number.isFinite(limit) ? limit : 50 })
  const tokens = await purgeOldResetTokens()
  if (!r.smtp) console.log('[mail:flush] SMTP belum dikonfigurasi: tidak ada email yang dikirim.')
  console.log(
    `[mail:flush] dicoba=${r.dicoba} terkirim=${r.terkirim} gagal=${r.gagal} sibuk=${r.sibuk} ` +
      `dihapus_terkirim_lama=${r.dihapus} token_reset_dihapus=${tokens}`,
  )
  // Gagal kirim bukan galat skrip (exit 0): baris tetap di antrean dan dicoba lagi pada jalan berikutnya.
} catch (err) {
  console.error('[mail:flush] gagal:', err instanceof Error ? `${err.name}${err.code ? ` (${err.code})` : ''}` : typeof err)
  code = 1
} finally {
  await closePool().catch(() => {})
}
process.exitCode = code

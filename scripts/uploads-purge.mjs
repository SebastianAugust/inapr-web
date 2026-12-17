#!/usr/bin/env node
/**
 * Pembersihan unggahan bukti bayar (R16). Cocok dipanggil cron hosting, mis. tiap jam:
 *
 *   npm run uploads:purge
 *   npm run uploads:purge -- --retensi-hari 365     (menimpa UPLOAD_RETENTION_DAYS untuk jalan ini)
 *
 * - Unggahan yang tidak tertaut ke pendaftaran (status temp) > 24 jam: berkas + baris dihapus.
 * - Retensi (opsional): UPLOAD_RETENTION_DAYS=N -> berkas pendaftaran yang sudah Disetujui/Ditolak > N hari dihapus.
 * - Berkas yatim di UPLOAD_DIR (barisnya sudah tidak ada, mis. pendaftaran dihapus) dan sisa .part > 1 jam dihapus.
 * - Tanpa UPLOAD_DIR: tidak melakukan apa pun. Output hanya angka; kode keluar 1 bila DB gagal.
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

const args = process.argv.slice(2)
let retentionDays
const i = args.indexOf('--retensi-hari')
if (i >= 0) {
  const n = Number(args[i + 1])
  if (!Number.isInteger(n) || n < 1) {
    console.error('[uploads:purge] --retensi-hari harus bilangan bulat >= 1')
    process.exit(2)
  }
  retentionDays = n
}

const { activeUploadConfig, purgeUploads } = await import('../lib/uploads.ts')
const { closePool } = await import('../lib/db.ts')

let code = 0
try {
  if (!activeUploadConfig()) {
    console.log('[uploads:purge] UPLOAD_DIR belum dikonfigurasi: tidak ada yang dibersihkan.')
  } else {
    const r = await purgeUploads(retentionDays === undefined ? {} : { retentionDays })
    console.log(
      `[uploads:purge] temp_dihapus=${r.tempDihapus} retensi=${r.retensiAktif ? 'aktif' : 'mati'} ` +
        `retensi_dihapus=${r.retensiDihapus} yatim_dihapus=${r.yatimDihapus} galat_berkas=${r.galat}`,
    )
  }
} catch (err) {
  console.error('[uploads:purge] gagal:', err instanceof Error ? `${err.name}${err.code ? ` (${err.code})` : ''}` : typeof err)
  code = 1
} finally {
  await closePool().catch(() => {})
}
process.exitCode = code

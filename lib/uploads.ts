import 'server-only'
import { createHash, randomBytes } from 'node:crypto'
import { mkdir, open, readdir, readFile, rename, stat, unlink } from 'node:fs/promises'
import path from 'node:path'
import { writeAudit, type Actor } from './audit.ts'
import { db, type SqlValue } from './db.ts'
import { failFrom, type GuardFailCode } from './guard.ts'
import { fail, ok, type Result } from './result.ts'
import {
  isUploadId,
  isUploadMime,
  MAX_UPLOAD_BYTES,
  UPLOAD_REL_PATH_RE,
  UPLOAD_TEMP_HOURS,
  uploadConfigFromEnv,
  uploadRelPath,
  type UploadConfig,
  type UploadMime,
} from './upload-core.ts'

/**
 * Penyimpanan unggahan bukti bayar (R16). Berkas di UPLOAD_DIR (di luar public/ dan folder aplikasi), nama acak,
 * izin sempit (folder 0700, berkas 0600; di Windows mengikuti ACL folder induk). UPLOAD_DIR TIDAK PERNAH disajikan
 * langsung: admin membaca lewat GET /admin/berkas/[id] (lib/upload-routes.ts). Log hanya label + kode, tanpa nama
 * berkas asli, isi, atau IP.
 */

function log(what: string): void {
  console.error('[uploads]', what)
}

const g = globalThis as typeof globalThis & { __inaprUploadConfigLogged?: string }

/** Konfigurasi aktif, atau null bila fitur nonaktif / salah konfigurasi (dicatat SEKALI, alasan saja). */
export function activeUploadConfig(env: Record<string, string | undefined> = process.env): UploadConfig | null {
  const r = uploadConfigFromEnv(env, process.cwd(), path)
  if (r.ok) return r.config
  if (env.UPLOAD_DIR?.trim() && g.__inaprUploadConfigLogged !== r.reason) {
    g.__inaprUploadConfigLogged = r.reason
    log(`konfigurasi tidak valid: ${r.reason}; unggah nonaktif`)
  }
  return null
}

export function isUploadConfigured(): boolean {
  return activeUploadConfig() !== null
}

/** Path absolut berkas; null bila path relatif tidak sesuai pola atau keluar dari UPLOAD_DIR. */
export function resolveUploadPath(dir: string, rel: string): string | null {
  if (!UPLOAD_REL_PATH_RE.test(rel)) return null
  const abs = path.resolve(dir, ...rel.split('/'))
  const back = path.relative(dir, abs)
  if (back.startsWith('..') || path.isAbsolute(back)) return null
  return abs
}

export type SaveFailCode = GuardFailCode | 'not_configured' | 'quota' | 'io'

/**
 * Simpan berkas yang SUDAH lolos detectUploadType. Kuota unggahan tak tertaut diperiksa dulu (jumlah & ukuran total).
 * Tulis ke berkas sementara (flag wx, 0600) -> rename -> INSERT. Gagal INSERT -> berkas dihapus.
 */
export async function saveUpload(data: Buffer, mime: UploadMime): Promise<Result<{ id: string }, SaveFailCode>> {
  const cfg = activeUploadConfig()
  if (!cfg) return fail('not_configured')
  if (data.length === 0 || data.length > MAX_UPLOAD_BYTES) return fail('invalid')
  try {
    const [q] = await db.select<{ n: number; total: number | string | null }>(
      "SELECT COUNT(*) AS n, COALESCE(SUM(ukuran), 0) AS total FROM uploads WHERE status = 'temp'",
    )
    if (Number(q?.n ?? 0) >= cfg.maxTempFiles || Number(q?.total ?? 0) + data.length > cfg.maxTempBytes) {
      log('kuota unggahan tak tertaut penuh')
      return fail('quota')
    }
  } catch (err) {
    return failFrom('saveUpload.quota', err)
  }

  const id = randomBytes(16).toString('hex')
  const rel = uploadRelPath(id, mime)
  const abs = resolveUploadPath(cfg.dir, rel)
  if (!abs) return fail('io')
  const tmp = path.join(path.dirname(abs), `.${id}.part`)
  try {
    await mkdir(cfg.dir, { recursive: true, mode: 0o700 })
    await mkdir(path.dirname(abs), { recursive: true, mode: 0o700 })
    const fh = await open(tmp, 'wx', 0o600)
    try {
      await fh.writeFile(data)
      await fh.sync().catch(() => {})
    } finally {
      await fh.close()
    }
    await rename(tmp, abs)
  } catch (err) {
    await unlink(tmp).catch(() => {})
    log(`gagal menulis berkas (${(err as NodeJS.ErrnoException)?.code ?? 'io'})`)
    return fail('io')
  }
  const sha256 = createHash('sha256').update(data).digest('hex')
  try {
    await db.run(
      "INSERT INTO uploads (id, path, mime, ukuran, sha256, status, created_at) VALUES (?, ?, ?, ?, ?, 'temp', UTC_TIMESTAMP())",
      [id, rel, mime, data.length, sha256],
    )
  } catch (err) {
    await unlink(abs).catch(() => {})
    return failFrom('saveUpload.insert', err)
  }
  return ok({ id })
}

// ---------- admin ----------

export type UploadRow = {
  id: string
  path: string
  mime: string
  ukuran: number
  sha256: string
  status: 'temp' | 'linked'
  registration_id: number | null
  created_at: Date
}

/** Unggahan milik satu pendaftaran (untuk halaman detail admin; tanpa path). */
export async function listUploadsForRegistration(
  registrationId: number,
): Promise<Result<{ items: { id: string; mime: UploadMime; ukuran: number; created_at: Date }[] }, GuardFailCode>> {
  try {
    const rows = await db.select<{ id: string; mime: string; ukuran: number; created_at: Date }>(
      "SELECT id, mime, ukuran, created_at FROM uploads WHERE registration_id = ? AND status = 'linked' ORDER BY created_at, id",
      [registrationId],
    )
    return ok({ items: rows.filter((r) => isUploadMime(r.mime)).map((r) => ({ ...r, mime: r.mime as UploadMime })) })
  } catch (err) {
    return failFrom('listUploadsForRegistration', err)
  }
}

export type ReadFailCode = GuardFailCode | 'not_found' | 'not_configured'

/**
 * Baca berkas TERTAUT untuk admin + catat akses di audit_log (id berkas & id pendaftaran, bukan isi). Audit gagal ->
 * berkas tidak disajikan. Ukuran & SHA-256 dicocokkan dengan DB (berkas diganti di disk -> not_found + log).
 */
export async function readUploadForAdmin(
  id: string,
  actor: Actor,
  opts: { download?: boolean } = {},
): Promise<Result<{ data: Buffer; mime: UploadMime; registrationId: number | null }, ReadFailCode>> {
  if (!isUploadId(id)) return fail('not_found')
  const cfg = activeUploadConfig()
  if (!cfg) return fail('not_configured')
  let row: UploadRow | undefined
  try {
    ;[row] = await db.select<UploadRow>(
      'SELECT id, path, mime, ukuran, sha256, status, registration_id, created_at FROM uploads WHERE id = ?',
      [id],
    )
  } catch (err) {
    return failFrom('readUploadForAdmin', err)
  }
  // Unggahan yang belum tertaut ke pendaftaran tidak bisa dibuka admin (tidak ada konteksnya).
  if (!row || row.status !== 'linked' || !isUploadMime(row.mime)) return fail('not_found')
  const abs = resolveUploadPath(cfg.dir, row.path)
  if (!abs) return fail('not_found')
  let data: Buffer
  try {
    const st = await stat(abs)
    if (!st.isFile() || st.size !== Number(row.ukuran) || st.size > MAX_UPLOAD_BYTES) {
      log('berkas di disk tidak cocok dengan DB')
      return fail('not_found')
    }
    data = await readFile(abs)
  } catch {
    log('berkas tidak ditemukan di disk')
    return fail('not_found')
  }
  if (createHash('sha256').update(data).digest('hex') !== row.sha256) {
    log('SHA-256 berkas tidak cocok dengan DB')
    return fail('not_found')
  }
  try {
    await writeAudit(db, actor, {
      aksi: opts.download ? 'upload.download' : 'upload.view',
      entitas: 'uploads',
      entitasId: row.id,
      detail: row.registration_id ? `pendaftaran ${row.registration_id}` : null,
    })
  } catch (err) {
    return failFrom('readUploadForAdmin.audit', err)
  }
  return ok({ data, mime: row.mime, registrationId: row.registration_id })
}

// ---------- pembersihan ----------

export type PurgeSummary = {
  tempDihapus: number
  retensiDihapus: number
  yatimDihapus: number
  galat: number
  retensiAktif: boolean
}

async function removeFile(abs: string | null): Promise<boolean> {
  if (!abs) return true
  try {
    await unlink(abs)
    return true
  } catch (err) {
    return (err as NodeJS.ErrnoException)?.code === 'ENOENT'
  }
}

async function deleteRows(cfg: UploadConfig, rows: { id: string; path: string }[]): Promise<{ n: number; galat: number }> {
  let n = 0
  let galat = 0
  for (const r of rows) {
    if (!(await removeFile(resolveUploadPath(cfg.dir, r.path)))) {
      galat++
      continue
    }
    const w = await db.run('DELETE FROM uploads WHERE id = ?', [r.id])
    n += w.affectedRows
  }
  return { n, galat }
}

/**
 * `npm run uploads:purge` (cron):
 * 1. unggahan `temp` > 24 jam (tidak pernah tertaut) -> berkas + baris dihapus;
 * 2. retensi (UPLOAD_RETENTION_DAYS, opsional): unggahan pendaftaran yang sudah Disetujui/Ditolak > N hari -> dihapus
 *    (dicatat satu baris audit `upload.retensi` berisi jumlah);
 * 3. berkas yatim di UPLOAD_DIR (tidak ada barisnya, mis. pendaftaran dihapus -> CASCADE) dan sisa `.part`
 *    yang lebih tua dari `orphanMinAgeMs` -> dihapus. Hanya nama berpola unggahan yang disentuh.
 */
export async function purgeUploads(
  opts: { tempHours?: number; retentionDays?: number | null; orphanMinAgeMs?: number; now?: number } = {},
): Promise<PurgeSummary> {
  const cfg = activeUploadConfig()
  const out: PurgeSummary = { tempDihapus: 0, retensiDihapus: 0, yatimDihapus: 0, galat: 0, retensiAktif: false }
  if (!cfg) return out
  const tempHours = opts.tempHours ?? UPLOAD_TEMP_HOURS
  const retentionDays = opts.retentionDays === undefined ? cfg.retentionDays : opts.retentionDays
  const orphanMinAgeMs = opts.orphanMinAgeMs ?? 60 * 60 * 1000
  const now = opts.now ?? Date.now()

  const temp = await db.select<{ id: string; path: string }>(
    "SELECT id, path FROM uploads WHERE status = 'temp' AND created_at < UTC_TIMESTAMP() - INTERVAL ? HOUR ORDER BY created_at LIMIT 5000",
    [tempHours],
  )
  const t = await deleteRows(cfg, temp)
  out.tempDihapus = t.n
  out.galat += t.galat

  if (retentionDays !== null && retentionDays > 0) {
    out.retensiAktif = true
    const old = await db.select<{ id: string; path: string }>(
      `SELECT u.id, u.path FROM uploads u JOIN registrations r ON r.id = u.registration_id
        WHERE u.status = 'linked' AND r.status <> 'Pending' AND r.updated_at < UTC_TIMESTAMP() - INTERVAL ? DAY
        ORDER BY u.created_at LIMIT 5000`,
      [retentionDays],
    )
    const r = await deleteRows(cfg, old)
    out.retensiDihapus = r.n
    out.galat += r.galat
    if (r.n > 0) {
      await writeAudit(db, { adminId: null }, {
        aksi: 'upload.retensi',
        entitas: 'uploads',
        detail: `dihapus ${r.n} berkas (retensi ${retentionDays} hari)`,
      })
    }
  }

  // Berkas yatim.
  let subdirs: string[] = []
  try {
    subdirs = (await readdir(cfg.dir, { withFileTypes: true })).filter((d) => d.isDirectory() && /^[0-9a-f]{2}$/.test(d.name)).map((d) => d.name)
  } catch {
    subdirs = []
  }
  for (const sub of subdirs) {
    let names: string[] = []
    try {
      names = await readdir(path.join(cfg.dir, sub))
    } catch {
      continue
    }
    const candidates: { rel: string; abs: string; part: boolean }[] = []
    for (const name of names) {
      const part = /^\.[0-9a-f]{32}\.part$/.test(name)
      const rel = `${sub}/${name}`
      if (!part && !UPLOAD_REL_PATH_RE.test(rel)) continue
      const abs = path.join(cfg.dir, sub, name)
      try {
        const st = await stat(abs)
        if (!st.isFile() || now - st.mtimeMs < orphanMinAgeMs) continue
      } catch {
        continue
      }
      candidates.push({ rel, abs, part })
    }
    const files = candidates.filter((c) => !c.part)
    const known = new Set<string>()
    for (let i = 0; i < files.length; i += 500) {
      const chunk = files.slice(i, i + 500)
      if (!chunk.length) continue
      const rows = await db.select<{ path: string }>(
        `SELECT path FROM uploads WHERE path IN (${chunk.map(() => '?').join(',')})`,
        chunk.map((c) => c.rel) as SqlValue[],
      )
      for (const r of rows) known.add(r.path)
    }
    for (const c of candidates) {
      if (!c.part && known.has(c.rel)) continue
      if (await removeFile(c.abs)) out.yatimDihapus++
      else out.galat++
    }
  }
  return out
}

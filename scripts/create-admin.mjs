#!/usr/bin/env node
// Manajemen akun admin dari terminal (R6). Password TIDAK PERNAH diterima lewat argumen CLI dan tidak pernah dicetak.
//
//   npm run admin:create                               -> buat admin baru (prompt: email, nama, peran, password x2)
//   npm run admin:create -- --reset-password <email>   -> ganti password + cabut semua sesi + buka kunci
//   npm run admin:unlock -- <email>                    -> buka kunci akun (gagal_login=0, terkunci_sampai=NULL)
//
// Password dibaca tersembunyi dari terminal (TTY). Bila stdin bukan TTY (mis. dipipe dari pengelola rahasia),
// tiap jawaban dibaca per baris dari stdin, berurutan.
// Membaca DB_HOST, DB_PORT, DB_USER, DB_PASSWORD, DB_NAME dari env (.env.local / .env dimuat bila ada).
import path from 'node:path';
import { Writable } from 'node:stream';
import { createInterface } from 'node:readline/promises';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { loadEnvFiles, dbConfigFromEnv } from './migrate.mjs';
import { checkPasswordStrength, hashPassword } from '../lib/auth/password.ts';

const ROLES = ['superadmin', 'pengurus'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// ---------- input ----------

export function createPrompter() {
  const tty = Boolean(process.stdin.isTTY);
  let muted = false;
  const output = new Writable({
    write(chunk, enc, cb) {
      if (!muted) process.stdout.write(chunk, enc);
      cb();
    },
  });
  const rl = createInterface({ input: process.stdin, output, terminal: tty });
  const lines = tty ? null : rl[Symbol.asyncIterator]();
  rl.on('SIGINT', () => {
    process.stdout.write('\nDibatalkan.\n');
    process.exit(130);
  });

  async function ask(label, { hidden = false } = {}) {
    process.stdout.write(label);
    let answer;
    if (tty) {
      muted = hidden;
      try {
        answer = await rl.question('');
      } finally {
        muted = false;
      }
      if (hidden) process.stdout.write('\n');
    } else {
      const next = await lines.next();
      if (next.done) throw new Error('input berakhir sebelum semua pertanyaan dijawab');
      answer = next.value;
      process.stdout.write('\n');
    }
    return hidden ? answer : answer.trim();
  }
  return { ask, close: () => rl.close() };
}

export async function askPassword(p, ctx) {
  for (let i = 0; i < 3; i++) {
    const pw = await p.ask('Kata sandi baru (tersembunyi): ', { hidden: true });
    const strength = checkPasswordStrength(pw, ctx);
    if (!strength.ok) {
      console.error(`  ${strength.reason}`);
      continue;
    }
    const again = await p.ask('Ulangi kata sandi: ', { hidden: true });
    if (again !== pw) {
      console.error('  Kata sandi tidak sama.');
      continue;
    }
    return pw;
  }
  throw new Error('kata sandi tidak valid setelah 3 percobaan');
}

function normalizeEmail(raw) {
  const email = String(raw || '').trim().toLowerCase();
  if (email.length > 254 || !EMAIL_RE.test(email)) return null;
  return email;
}

// ---------- DB ----------

async function connect() {
  loadEnvFiles();
  const cfg = dbConfigFromEnv();
  if (!cfg.database) throw new Error('DB_NAME belum diatur');
  const conn = await mysql.createConnection({
    host: cfg.host,
    port: cfg.port,
    user: cfg.user,
    password: cfg.password,
    database: cfg.database,
    charset: 'utf8mb4_unicode_ci',
    timezone: 'Z',
    connectTimeout: 10_000,
  });
  await conn.query("SET time_zone = '+00:00'");
  return conn;
}

async function audit(conn, adminId, aksi, entitasId, detail) {
  await conn.query(
    'INSERT INTO audit_log (admin_id, aksi, entitas, entitas_id, detail, ip, created_at) VALUES (?, ?, ?, ?, ?, NULL, UTC_TIMESTAMP())',
    [adminId, aksi, 'admin', String(entitasId), detail],
  );
}

async function findAdmin(conn, email) {
  const [rows] = await conn.query('SELECT id, nama FROM admins WHERE email = ? LIMIT 1', [email]);
  return rows[0] || null;
}

// ---------- perintah ----------

async function createAdmin(conn, p) {
  const email = normalizeEmail(await p.ask('Email admin: '));
  if (!email) throw new UserError('email tidak valid');
  if (await findAdmin(conn, email)) throw new UserError('email sudah terdaftar sebagai admin (pakai --reset-password untuk mengganti kata sandi)');
  const nama = (await p.ask('Nama lengkap: ')).replace(/\s+/g, ' ');
  if (!nama || nama.length > 200) throw new UserError('nama wajib diisi (maks. 200 karakter)');
  const [[{ n }]] = await conn.query('SELECT COUNT(*) AS n FROM admins');
  const defRole = Number(n) === 0 ? 'superadmin' : 'pengurus';
  const roleRaw = (await p.ask(`Peran (${ROLES.join('/')}) [${defRole}]: `)).toLowerCase() || defRole;
  if (!ROLES.includes(roleRaw)) throw new UserError(`peran harus salah satu dari: ${ROLES.join(', ')}`);
  const password = await askPassword(p, { email, nama });
  const hash = await hashPassword(password);
  await conn.beginTransaction();
  try {
    const [res] = await conn.query(
      'INSERT INTO admins (email, nama, kata_sandi_hash, peran, aktif, gagal_login) VALUES (?, ?, ?, ?, 1, 0)',
      [email, nama, hash, roleRaw],
    );
    await audit(conn, null, 'admin_dibuat', res.insertId, `peran ${roleRaw}, via skrip`);
    await conn.commit();
    console.log(`Admin dibuat (id ${res.insertId}, peran ${roleRaw}).`);
  } catch (err) {
    await conn.rollback().catch(() => {});
    if (err && err.code === 'ER_DUP_ENTRY') throw new UserError('email sudah terdaftar sebagai admin');
    throw err;
  }
}

async function resetPassword(conn, p, rawEmail) {
  const email = normalizeEmail(rawEmail);
  if (!email) throw new UserError('email tidak valid');
  const admin = await findAdmin(conn, email);
  if (!admin) throw new UserError('admin dengan email itu tidak ditemukan');
  const password = await askPassword(p, { email, nama: admin.nama });
  const hash = await hashPassword(password);
  await conn.beginTransaction();
  try {
    await conn.query('UPDATE admins SET kata_sandi_hash = ?, gagal_login = 0, terkunci_sampai = NULL WHERE id = ?', [hash, admin.id]);
    const [del] = await conn.query('DELETE FROM admin_sessions WHERE admin_id = ?', [admin.id]);
    await audit(conn, null, 'password_direset', admin.id, `via skrip; ${del.affectedRows} sesi dicabut`);
    await conn.commit();
    console.log(`Kata sandi admin id ${admin.id} diganti; ${del.affectedRows} sesi dicabut.`);
  } catch (err) {
    await conn.rollback().catch(() => {});
    throw err;
  }
}

async function unlock(conn, rawEmail) {
  const email = normalizeEmail(rawEmail);
  if (!email) throw new UserError('email tidak valid');
  const admin = await findAdmin(conn, email);
  if (!admin) throw new UserError('admin dengan email itu tidak ditemukan');
  await conn.query('UPDATE admins SET gagal_login = 0, terkunci_sampai = NULL WHERE id = ?', [admin.id]);
  await audit(conn, null, 'akun_dibuka', admin.id, 'via skrip');
  console.log(`Kunci akun admin id ${admin.id} dibuka.`);
}

class UserError extends Error {}

function usage() {
  console.log(
    [
      'Pemakaian:',
      '  npm run admin:create',
      '  npm run admin:create -- --reset-password <email>',
      '  npm run admin:unlock -- <email>',
      'Kata sandi selalu diminta lewat prompt tersembunyi, tidak pernah lewat argumen.',
    ].join('\n'),
  );
}

export async function main(argv = process.argv.slice(2)) {
  if (argv.includes('--help') || argv.includes('-h')) return usage();
  if (argv.some((a) => /^--(password|pass|pw)(=|$)/i.test(a))) {
    console.error('Kata sandi tidak boleh lewat argumen CLI. Jalankan tanpa itu; kata sandi akan diminta.');
    process.exitCode = 2;
    return;
  }
  let mode = 'create';
  let email;
  if (argv[0] === '--reset-password') [mode, email] = ['reset', argv[1]];
  else if (argv[0] === '--unlock') [mode, email] = ['unlock', argv[1]];
  else if (argv.length > 0) {
    usage();
    process.exitCode = 2;
    return;
  }
  if (mode !== 'create' && !email) {
    usage();
    process.exitCode = 2;
    return;
  }

  let conn;
  try {
    conn = await connect();
  } catch (err) {
    // Jangan cetak pesan mentah (bisa memuat host/pengguna); cukup kode.
    console.error(`Tidak bisa terhubung ke database (${err?.code || err?.message || 'galat'}). Periksa .env.local (lihat .env.example).`);
    process.exitCode = 1;
    return;
  }
  const p = mode === 'unlock' ? null : createPrompter();
  try {
    if (mode === 'create') await createAdmin(conn, p);
    else if (mode === 'reset') await resetPassword(conn, p, email);
    else await unlock(conn, email);
  } catch (err) {
    if (err instanceof UserError) console.error(`Gagal: ${err.message}.`);
    else console.error(`Gagal: ${err?.code || err?.message || 'galat tak terduga'}.`);
    process.exitCode = 1;
  } finally {
    p?.close();
    await conn.end().catch(() => {});
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) await main();

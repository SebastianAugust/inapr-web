#!/usr/bin/env node
// R5: impor anggota lama dari CSV privat (di luar repo) ke tabel members.
//   npm run import:legacy -- <path-csv>                 -> DRY-RUN (default; tidak menulis apa pun)
//   npm run import:legacy -- <path-csv> --apply         -> tulis, satu transaksi, idempoten
// Opsi:
//   --offline            validasi berkas saja, tanpa koneksi DB (hanya dry-run)
//   --allow-conflicts    ikut menambahkan baris konflik (nomor bentrok -> nomor NULL; nama kembar -> ditambah)
//   --yes-i-am-sure      izinkan --apply ke DB_HOST yang bukan 127.0.0.1/localhost
// Nomor keanggotaan TIDAK pernah dicetak penuh (hanya di-mask) dan tidak ditulis ke audit_log.
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { normKey, maskNo } from './parse-legacy-members.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);
const NO_RE = /^\d{11}$/;

/** Parser CSV minimal (kutip ganda, BOM, CRLF). */
export function parseCsv(text) {
  const src = text.replace(/^﻿/, '');
  const rows = [];
  let row = [];
  let cur = '';
  let q = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) {
      if (c === '"') {
        if (src[i + 1] === '"') { cur += '"'; i++; } else q = false;
      } else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(cur); cur = '';
      if (row.some((v) => v !== '')) rows.push(row);
      row = [];
    } else cur += c;
  }
  row.push(cur);
  if (row.some((v) => v !== '')) rows.push(row);
  return rows;
}

/** Validasi CSV -> { entries, errors }. entries: {no, nama, nomor}. */
export function readEntries(text) {
  const rows = parseCsv(text);
  const errors = [];
  const entries = [];
  const head = (rows[0] || []).map((h) => h.trim().toLowerCase());
  const iNo = head.indexOf('no'), iNama = head.indexOf('nama'), iNomor = head.indexOf('nomor_keanggotaan_lama');
  if (iNama < 0 || iNomor < 0) return { entries, errors: ['header harus memuat: nama, nomor_keanggotaan_lama'] };
  rows.slice(1).forEach((r, idx) => {
    const line = idx + 2;
    const nama = (r[iNama] ?? '').replace(/\s+/g, ' ').trim();
    const nomor = (r[iNomor] ?? '').replace(/\s+/g, '');
    const no = iNo >= 0 ? r[iNo] : String(idx + 1);
    if (!nama) return errors.push(`baris CSV ${line}: nama kosong`);
    if (nama.length > 200) return errors.push(`baris CSV ${line}: nama > 200 karakter`);
    if (nomor && !NO_RE.test(nomor)) return errors.push(`baris CSV ${line}: nomor bukan 11 digit (${maskNo(nomor)})`);
    entries.push({ no, nama, nomor });
  });
  return { entries, errors };
}

/**
 * Rencana impor (murni, tanpa I/O).
 * existing: [{nama, nomor}] dari DB. Hasil: { add:[{nama,nomor,note?}], skip:[{no,why}], conflict:[{no,why}] }.
 * Pertimbangan: nomor sama + (nama sama) = duplikat -> lewati; nomor sama + nama beda = KONFLIK;
 * nama (normalisasi) sama: salah satu tanpa nomor = duplikat (nomor diisi bila entri pertama kosong);
 * dua nomor berbeda = KONFLIK.
 */
export function plan(entries, existing, { allowConflicts = false } = {}) {
  const byKey = new Map();
  const byNo = new Map();
  for (const e of existing) {
    const k = normKey(e.nama);
    if (k && !byKey.has(k)) byKey.set(k, { nomor: e.nomor || '', inDb: true });
    if (e.nomor) byNo.set(e.nomor, { key: k, inDb: true });
  }
  const add = [];
  const skip = [];
  const conflict = [];
  for (const e of entries) {
    const k = normKey(e.nama);
    const hitNo = e.nomor ? byNo.get(e.nomor) : undefined;
    const hitKey = byKey.get(k);
    if (hitNo && hitNo.key === k) { skip.push({ no: e.no, why: hitNo.inDb ? 'sudah ada (nomor+nama)' : 'duplikat dalam berkas (nomor+nama)' }); continue; }
    if (hitNo) {
      conflict.push({ no: e.no, why: 'nomor sudah dipakai nama lain' });
      if (allowConflicts && !hitKey) {
        add.push({ nama: e.nama, nomor: '', note: 'nomor-bentrok' });
        byKey.set(k, { nomor: '', inDb: false });
      }
      continue;
    }
    if (hitKey) {
      if (!e.nomor || !hitKey.nomor || hitKey.nomor === e.nomor) {
        // duplikat nama; bila entri tersimpan belum bernomor dan baris ini bernomor, isi nomor (hanya entri dari berkas ini)
        const prev = add.find((a) => normKey(a.nama) === k);
        if (prev && !prev.nomor && e.nomor) { prev.nomor = e.nomor; byNo.set(e.nomor, { key: k, inDb: false }); hitKey.nomor = e.nomor; }
        skip.push({ no: e.no, why: hitKey.inDb ? 'sudah ada (nama)' : 'duplikat dalam berkas (nama)' });
        continue;
      }
      conflict.push({ no: e.no, why: 'nama kembar dengan nomor berbeda' });
      if (allowConflicts) {
        add.push({ nama: e.nama, nomor: e.nomor, note: 'nama-kembar' });
        byNo.set(e.nomor, { key: k, inDb: false });
      }
      continue;
    }
    add.push({ nama: e.nama, nomor: e.nomor });
    byKey.set(k, { nomor: e.nomor, inDb: false });
    if (e.nomor) byNo.set(e.nomor, { key: k, inDb: false });
  }
  return { add, skip, conflict };
}

function loadEnv() {
  for (const name of ['.env.local', '.env']) {
    const f = path.join(ROOT, name);
    if (existsSync(f)) process.loadEnvFile(f);
  }
}

function summary(p, errors, mode) {
  const lines = [
    `Mode            : ${mode}`,
    `Baris tidak valid: ${errors.length}`,
    `Akan ditambah   : ${p.add.length} (bernomor ${p.add.filter((a) => a.nomor).length}, tanpa nomor ${p.add.filter((a) => !a.nomor).length})`,
    `Dilewati        : ${p.skip.length}`,
    `Konflik         : ${p.conflict.length}`,
  ];
  for (const x of errors.slice(0, 20)) lines.push(`  ! ${x}`);
  for (const x of p.conflict.slice(0, 20)) lines.push(`  ? baris ${x.no}: ${x.why}`);
  return lines.join('\n');
}

async function main() {
  const args = process.argv.slice(2);
  const flags = new Set(args.filter((a) => a.startsWith('--')));
  const file = args.find((a) => !a.startsWith('--'));
  if (!file) {
    console.error('Pakai: npm run import:legacy -- <path-csv> [--apply] [--offline] [--allow-conflicts] [--yes-i-am-sure]');
    process.exit(2);
  }
  const apply = flags.has('--apply');
  const offline = flags.has('--offline');
  const allowConflicts = flags.has('--allow-conflicts');
  if (apply && offline) { console.error('--apply tidak bisa bersama --offline'); process.exit(2); }

  const { entries, errors } = readEntries(readFileSync(path.resolve(file), 'utf8'));
  if (errors.length && apply) { console.error(summary({ add: [], skip: [], conflict: [] }, errors, 'BATAL')); console.error('Perbaiki CSV dulu.'); process.exit(1); }

  if (offline) {
    console.log(summary(plan(entries, [], { allowConflicts }), errors, 'DRY-RUN offline (tanpa DB)'));
    return;
  }

  loadEnv();
  const host = process.env.DB_HOST || '127.0.0.1';
  if (apply && !LOCAL_HOSTS.has(host) && !flags.has('--yes-i-am-sure')) {
    console.error(`DITOLAK: DB_HOST=${host} bukan lokal. Tambahkan --yes-i-am-sure bila yakin (setelah backup).`);
    process.exit(1);
  }
  if (!process.env.DB_USER) { console.error('DB_USER belum diatur (.env.local).'); process.exit(1); }
  const { default: mysql } = await import('mysql2/promise');
  const conn = await mysql.createConnection({
    host,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || undefined,
    charset: 'utf8mb4_unicode_ci',
    connectTimeout: 10_000,
  });
  try {
    const load = async () => {
      const [rows] = await conn.query('SELECT nama, nomor_keanggotaan_lama AS nomor FROM members');
      return rows.map((r) => ({ nama: r.nama, nomor: r.nomor || '' }));
    };
    if (!apply) {
      console.log(summary(plan(entries, await load(), { allowConflicts }), errors, `DRY-RUN (DB ${host}) - tidak ada yang ditulis`));
      return;
    }
    await conn.beginTransaction();
    try {
      const p = plan(entries, await load(), { allowConflicts });
      for (const a of p.add) {
        await conn.execute(
          "INSERT INTO members (member_id, nama, email, institusi, tahun_daftar, status, tampil_di_publik, nomor_keanggotaan_lama) VALUES (NULL, ?, NULL, NULL, NULL, 'Active', 1, ?)",
          [a.nama, a.nomor || null],
        );
      }
      const detail = `impor anggota lama: tambah=${p.add.length}, lewati=${p.skip.length}, konflik=${p.conflict.length}, allow_conflicts=${allowConflicts ? 1 : 0}`;
      await conn.execute("INSERT INTO audit_log (admin_id, aksi, entitas, entitas_id, detail, ip) VALUES (NULL, 'import_legacy_members', 'members', NULL, ?, NULL)", [detail]);
      await conn.commit();
      console.log(summary(p, errors, `APPLY (DB ${host}) - SELESAI, ${p.add.length} baris ditulis`));
    } catch (err) {
      await conn.rollback();
      console.error('GAGAL, rollback total:', err.code || err.message);
      process.exitCode = 1;
    }
  } finally {
    await conn.end();
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.error('Error:', e.code || e.message); process.exit(1); });
}

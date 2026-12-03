#!/usr/bin/env node
// R5: parser sekali pakai daftar anggota lama (sheet001.htm, cp1252) -> CSV privat/publik + laporan.
// Pakai: node scripts/parse-legacy-members.mjs [<sheet001.htm>] [<dir-keluaran>]
// Keluaran ada di rebuild\data (DI LUAR repo). Data pribadi: jangan dipindah ke repo.
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export function decodeEntities(s) {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);?/gi, (m, e) => {
    if (e[0] === '#') {
      const cp = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(cp) && cp > 0 && cp < 0x110000 ? String.fromCodePoint(cp) : m;
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}
export function cleanText(raw) {
  let s = raw.replace(/<[^>]*>/g, '');
  s = decodeEntities(s);
  // karakter aneh: pengganti U+FFFD, kontrol, zero-width, nbsp
  s = s.replace(/[�\u0000-\u001F\u007F-\u009F​-‏ ﻿]/g, ' ');
  return s.replace(/\s+/g, ' ').trim();
}
const TITLE =
  /\b(?:prof|dr|drs|dra|ir|ing|apt|hj|mkom|mt|msc|phd|ph\.?d|s\.?\s?(?:kom|t|si|pd|e|h|ds|ap)|m\.?\s?(?:t|sc|eng|si|kom|cs|ti|pd|m|a|ag)|st|se|sh|mm|mti|mcs)\b\.?/gi;
export function normKey(name) {
  let s = name.toLowerCase().replace(/[,;]/g, ' ');
  s = s.replace(TITLE, ' ');
  return s.replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}
export const hasTitle = (name) =>
  /(?:^|\s)(?:prof|dr|drs|dra|ir)\.?(?=\s)|,\s*[A-Za-z.]{2,}|\b(?:S\.?\s?(?:Kom|T|Si)|M\.?\s?(?:T|Kom|Sc|Eng|Cs)|Ph\.?D)\b/.test(name);
export const maskNo = (n) => (n ? n.slice(0, 3) + '*'.repeat(Math.max(0, n.length - 3)) : '(kosong)');

export function parse(html) {
  const rows = [...html.matchAll(/<tr[\s\S]*?<\/tr>/gi)].map((m) => m[0]);
  const out = [];
  for (const r of rows) {
    const cells = [...r.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) => cleanText(m[1]));
    // kolom: [kosong, No., Nama, Nomor]
    if (cells.length < 4 || !/^\d+$/.test(cells[1])) continue;
    out.push({ no: Number(cells[1]), nama: cells[2], nomor: cells[3].replace(/\s+/g, '') });
  }
  return out;
}

const csv = (v) => {
  const s = String(v ?? '');
  return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
};

function main() {
  const SRC = path.resolve(process.argv[2] || path.join(HERE, '..', '..', 'inapr.org', 'memberlist_files', 'sheet001.htm'));
  const OUT = path.resolve(process.argv[3] || path.join(HERE, '..', '..', 'rebuild', 'data'));
  const html = new TextDecoder('windows-1252').decode(readFileSync(SRC));
  const rows = parse(html);
  const anomalies = [];
  const keyMap = new Map();
  const noMap = new Map();
  for (const r of rows) {
    if (!r.nama) anomalies.push(`baris ${r.no}: nama kosong`);
    if (r.nomor && !/^\d{11}$/.test(r.nomor)) anomalies.push(`baris ${r.no}: nomor bukan 11 digit (${maskNo(r.nomor)}, panjang ${r.nomor.length})`);
    const k = normKey(r.nama);
    if (k) (keyMap.get(k) ?? keyMap.set(k, []).get(k)).push(r);
    if (r.nomor) (noMap.get(r.nomor) ?? noMap.set(r.nomor, []).get(r.nomor)).push(r);
  }
  const dupNames = [...keyMap.values()].filter((a) => a.length > 1);
  const dupNos = [...noMap.entries()].filter(([, a]) => a.length > 1);
  const withNo = rows.filter((r) => r.nomor).length;
  const nums = new Set(rows.map((r) => r.no));
  const maxNo = Math.max(...nums);
  const gaps = [];
  for (let i = 1; i <= maxNo; i++) if (!nums.has(i)) gaps.push(i);
  const titled = rows.filter((r) => hasTitle(r.nama)).length;

  mkdirSync(OUT, { recursive: true });
  const BOM = '﻿';
  writeFileSync(
    path.join(OUT, 'members-legacy-private.csv'),
    BOM + 'no,nama,nomor_keanggotaan_lama\r\n' + rows.map((r) => [r.no, r.nama, r.nomor].map(csv).join(',')).join('\r\n') + '\r\n',
  );
  const names = [...new Set(rows.map((r) => r.nama).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id', { sensitivity: 'base' }));
  writeFileSync(path.join(OUT, 'members-legacy-public.csv'), BOM + 'nama\r\n' + names.map(csv).join('\r\n') + '\r\n');

  const L = [];
  L.push('# Laporan migrasi anggota lama (R5)', '', 'PRIVAT: berkas ini hanya memuat jumlah dan contoh ber-mask. Jangan salin ke repo publik.', '');
  L.push('## Ringkasan');
  L.push(`- Total baris bernomor urut: ${rows.length} (harapan 348; ${rows.length === 348 ? 'cocok' : 'SELISIH ' + (rows.length - 348)})`);
  L.push(`- Nomor urut tertinggi: ${maxNo}; nomor urut hilang: ${gaps.length ? gaps.join(', ') : 'tidak ada'}`);
  L.push(`- Dengan nomor keanggotaan: ${withNo}; tanpa nomor: ${rows.length - withNo}`);
  L.push(`- Nomor 11 digit: ${rows.filter((r) => /^\d{11}$/.test(r.nomor)).length}`);
  L.push(`- Nama bergelar (heuristik): ${titled}`);
  L.push(`- Nama unik di CSV publik: ${names.length}`);
  L.push(`- Nomor ganda: ${dupNos.length}${dupNos.map(([n, a]) => ` [${maskNo(n)} pada baris ${a.map((x) => x.no).join('/')}]`).join('')}`);
  L.push(`- Nama kembar setelah normalisasi (huruf kecil, tanpa gelar): ${dupNames.length}`);
  for (const a of dupNames) L.push(`  - baris ${a.map((x) => x.no).join(' & ')} (inisial "${a[0].nama.slice(0, 1)}"; nomor: ${a.map((x) => maskNo(x.nomor)).join(' / ')})`);
  L.push('', '## Anomali');
  if (!anomalies.length) L.push('- Tidak ada anomali nama kosong / nomor bukan 11 digit.');
  for (const a of anomalies) L.push('- ' + a);
  L.push(`- ${rows.length - withNo} baris tanpa nomor (bukan error; nomor_keanggotaan_lama = NULL).`);
  L.push('', '## Keputusan');
  L.push('- Gelar dipertahankan apa adanya pada nama; hanya trim, spasi ganda, entitas HTML, dan karakter aneh yang dibersihkan.');
  L.push('- Nomor keanggotaan diperlakukan PRIVAT: hanya ada di members-legacy-private.csv dan kolom DB nomor_keanggotaan_lama; tidak pernah di API publik/log.');
  L.push('- Nama kembar (hasil normalisasi) tetap masuk CSV. Saat impor: nomor sama = duplikat (dilewati); nama kembar dengan nomor berbeda = KONFLIK (dilaporkan, tidak ditambahkan otomatis sampai ditinjau, kecuali --allow-name-dup); nama kembar sama-sama tanpa nomor = dilewati.');
  L.push('- Semua baris diimpor sebagai status Active, tampil_di_publik=1 (mentor menyetujui daftar nama publik); email/institusi/tahun_daftar/member_id NULL.');
  L.push('- Sumber bertanggal "19 April 2020" (data lama; mungkin sudah usang).');
  L.push('', '## Menjalankan impor', 'Lihat web\\docs\\IMPOR-ANGGOTA-LAMA.md. Ringkas:', '```', 'cd web', 'npm run import:legacy -- ..\\rebuild\\data\\members-legacy-private.csv            # dry-run', 'npm run import:legacy -- ..\\rebuild\\data\\members-legacy-private.csv --apply    # setelah ditinjau manusia (T14)', '```');
  writeFileSync(path.join(OUT, 'laporan-migrasi.md'), L.join('\n') + '\n');
  console.log(`baris=${rows.length} bernomor=${withNo} tanpa=${rows.length - withNo} nama-kembar=${dupNames.length} nomor-ganda=${dupNos.length} anomali=${anomalies.length} bergelar=${titled}`);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();

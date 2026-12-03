import test from 'node:test';
import assert from 'node:assert/strict';
import { plan, readEntries } from '../scripts/import-legacy-members.mjs';

const e = (no, nama, nomor = '') => ({ no, nama, nomor });

test('csv: validasi nomor dan nama kosong', () => {
  const r = readEntries('﻿no,nama,nomor_keanggotaan_lama\r\n1,"A, B",12345678901\r\n2,,\r\n3,C,123\r\n');
  assert.equal(r.entries.length, 1);
  assert.equal(r.entries[0].nama, 'A, B');
  assert.equal(r.errors.length, 2);
  assert.ok(!r.errors.join().includes('123456'));
});

test('plan: duplikat, konflik, idempoten', () => {
  const rows = [e(1, 'Budi Santoso', '20100000001'), e(2, 'Budi Santoso, S.T.'), e(3, 'Citra', '20100000001'), e(4, 'Dewi', '20100000002'), e(5, 'Dewi, M.T.', '20100000003'), e(6, 'Eka'), e(7, 'Eka', '20100000004')];
  const p = plan(rows, []);
  assert.deepEqual(p.add.map((a) => a.nama), ['Budi Santoso', 'Dewi', 'Eka']);
  assert.equal(p.add.find((a) => a.nama === 'Eka').nomor, '20100000004');
  assert.equal(p.conflict.length, 2);
  const again = plan(rows, p.add);
  assert.equal(again.add.length, 0);
  const forced = plan(rows, [], { allowConflicts: true });
  assert.equal(forced.add.length, 5);
  assert.equal(forced.add.find((a) => a.nama === 'Citra').nomor, '');
});

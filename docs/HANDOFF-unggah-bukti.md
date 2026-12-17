# HANDOFF — R16 unggah bukti bayar (web + inapr-frontend)

STATUS: SELESAI (2026-12-09). Rincian lengkap: docs/log/R16.md.

Prompt asli: R16 "unggah berkas bukti pembayaran" (alur dua langkah /api/public/uploads -> bukti_bayar_id; migrasi 003;
UPLOAD_DIR; /admin/berkas/[id]; uploads:purge; landing /daftar; tes + e2e; dokumen).

## 1. STATUS
- [x] Baca AGENTS.md, docs Next, KONTRAK-DATA.md, API.md
- [x] web: migrasi 003, upload-core/uploads/upload-routes, rute publik + admin, detail pendaftaran, CSP, purge, .env.example
- [x] web: tes unit + test:db + test:api + e2e (k)
- [x] inapr-frontend: upload.ts, FileField, RegistrationForm, i18n, KONTRAK-DATA, tes; lint/tsc/test/build
- [x] sinkron landing (dry-run lalu nyata; diff -rq IDENTIK, termasuk docs/log/03-files.txt)
- [x] dokumen: API, ADMIN-PANEL, DEPLOY-HOSTINGER (DRAF), RUNBOOK, LAUNCH-CHECKLIST, AUDIT-KEAMANAN, log R16, 03-files.txt
- [x] bersih: port 3000/3190 bebas, DB uji di-drop, folder tmp dihapus

## 2. SEDANG DIKERJAKAN
Tidak ada.

## 3. RENCANA LANJUTAN (untuk manusia)
1. Tinjau diff (git diff, read-only) lalu commit sendiri.
2. Hostinger: siapkan UPLOAD_DIR persisten di luar folder deploy, cron `npm run uploads:purge`, backup berkas + DB.
3. Uji nyata di produksi: JPG/PNG/PDF, berkas 3 MB, "Lihat bukti", audit.

## 4. KEPUTUSAN
Lihat docs/log/R16.md bagian 3.

## 5. HASIL TERAKHIR
- frontend: lint OK, tsc OK, test 32/32, build OK
- web: lint OK, tsc OK, unit 185/185, build OK, test:db 29/29, test:api 141/0, test:admin 28/0, test:auth 50/0, e2e 83/0 (1 dilewati: build)
- Ulang: `npm run test:db`; `next start -p 3000` (UPLOAD_DIR=<tmp abs>, APP_ORIGIN) lalu `npm run test:api`; `npm run e2e`

## 6. KONDISI LINGKUNGAN
- MySQL 3306 menyala sejak sebelum R16 (dibiarkan). Tidak ada proses node/next/browser uji tersisa.

## 7. ATURAN KERAS
- Tanpa git add/commit/push/rm/restore/stash/checkout/switch/reset/clean/merge/rebase/fetch.
- Jangan cetak .env/.env.local/password; tanpa data pribadi nyata; jangan ubah my.ini/GRANT; migrasi hanya menambah.
- Tulis hanya inapr-frontend/** dan web/** (web/landing hanya via sinkron). Jangan sentuh inapr.org, rebuild, web-next-*.

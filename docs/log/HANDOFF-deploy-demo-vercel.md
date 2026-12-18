# HANDOFF: deploy demo ke Vercel via CLI (tahap eksekusi)

STATUS: SELESAI (2026-12-18). Berkas lama HANDOFF-deploy-demo.md = persiapan kode (selesai).

## Status langkah
1. [x] `npx vercel whoami` = login (akun sebastianagustinolie-5451).
2. [x] DB online Aiven MySQL 8.4 (utf8mb4) terjangkau. `DATABASE_SSL=true` polos GAGAL (CA Aiven sendiri).
   Solusi: env baru `DATABASE_SSL_CA` (PEM), kode di env.ts, db/index.ts, drizzle.config.ts, env-produksi.ts,
   .env.example, tes env.test.ts; keputusan dicatat di KEPUTUSAN.md.
3. [x] db:migrate 0000..0004 sukses (19 tabel, batas_laju ada). db:seed sukses (ALLOW_REMOTE_SEED=ya), admin
   admin@inapr.example, sandi acak (hanya dilaporkan ke Bas di chat, tidak ditulis).
4. [x] vercel link (proyek inapr-demo), Blob store private inapr-demo-berkas (production), STORAGE_DRIVER=blob
5. [x] env production: SITE_URL SESSION_SECRET CRON_SECRET DATABASE_URL DATABASE_SSL DATABASE_SSL_CA STORAGE_DRIVER EMAIL_DRIVER BLOB_READ_WRITE_TOKEN (Sensitive; tidak bisa dibaca ulang)
6. [x] deploy prod OK: https://inapr-demo.vercel.app (sempat gagal: CRON_SECRET ada \r dari openssl Windows; pakai tr -d "\r\n")
7. [x] smoke test lulus (lihat DEPLOY-DEMO-HASIL.md)
8. [x] DEPLOY-DEMO-HASIL.md ditulis; lint 0, typecheck 0, npm test 252 lulus + 47 dilewati (tes MySQL, DB lokal mati)

## Rahasia (jangan ditulis di repo)
DATABASE_URL online + CA PEM hanya di env terminal / Vercel. Salinan CA sementara ada di folder scratchpad sesi
(di luar repo). Bila hilang: ambil ulang dari rantai TLS server atau konsol Aiven.

## Keputusan
- EMAIL_DRIVER=console (log Vercel). SMTP tidak dikarang.
- URL tanpa ?ssl-mode=REQUIRED; SSL lewat DATABASE_SSL=true + DATABASE_SSL_CA.

## Aturan keras
CLAUDE.md: tanpa git add/commit/push/stash/reset; hanya folder web; tanpa rahasia di repo.

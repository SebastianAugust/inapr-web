# HANDOFF: deploy demo Vercel (tugas 12)

STATUS: SELESAI (2026-12-18)

Prompt: siapkan demo Vercel (tanpa disk permanen, body 4,5 MB, cron GET harian, DB serverless). 11 langkah:
audit -> storage abstraksi (lokal/blob) -> batas unggah 4 MB untuk blob -> DB serverless (SSL, pool kecil, seed
lokal-saja kecuali ALLOW_REMOTE_SEED=ya) -> pembatas laju ke DB -> cron GET+POST + vercel.json -> PDF/font tracing +
maxDuration -> validasi env produksi -> cookie/tautan -> docs Vercel -> pindai rahasia.

## Status langkah
1. [x] Audit (docs/log/AUDIT-DEPLOY.md)
2. [x] src/lib/storage/{jenis,lokal,blob,index,batas,aliran}.ts + storage.test.ts (13). @vercel/blob 3.0.0 (akses
   PRIVATE, get() di server). berkas-privat/publik jadi pembungkus; route admin/berkas, akun/foto, media mengalirkan.
3. [x] batasKerasUnggah()/batasTotalKiriman() (blob 4 MB/berkas, total <= 4,3 MB untuk foto+bukti daftar);
   batasUnggahEfektif(mb, keras); langkahDaftar(batas) di beranda; pengaturan admin maks dari server; bodySizeLimit
   4.5mb bila blob (next.config, dibaca saat build).
4. [x] env.ts getDatabaseSsl/getDbPoolMax(3)/tujuanDatabase; db/index.ts opsiPool (maxIdle, idleTimeout 60s, ssl);
   drizzle.config.ts cetak tujuan + ssl; seed menolak host non-lokal kecuali ALLOW_REMOTE_SEED=ya (diuji).
5. [x] tabel batas_laju (drizzle/0004_batas_laju.sql, sudah diterapkan ke inapr_web), src/lib/batas-laju.ts async
   (gagal-terbuka, bersih 5% panggilan), 15 pemanggil pakai await; batas-laju.test.ts (4, MySQL).
6. [x] cron route GET+POST (tangani bersama, 401/503), maxDuration 60; vercel.json = isi asli Bas (services/rewrites)
   + "crons" saja (sempat tertimpa, sudah dipulihkan); route.test.ts (7).
7. [x] maxDuration 30 di 4 route PDF + 6 halaman ber-action PDF; font 3/3 di nft semua route/halaman PDF.
   Bukti (STORAGE_DRIVER=blob, token palsu, port 3210): kartu/surat/sertifikat 200 %PDF, daftar = pesan ramah,
   folder storage 0 berkas, token tidak muncul di log. Tanpa env: next start gagal dengan daftar NAMA variabel.
8. [x] src/lib/env-produksi.ts + src/instrumentation.ts (lewati NEXT_PHASE build); env-produksi.test.ts (5).
9. [x] cookie httpOnly+Lax+Secure(prod) sudah; getSiteUrl fallback VERCEL_PROJECT_PRODUCTION_URL; email pakai getSiteUrl.
10. [x] DEPLOY-DEMO.md ditulis ulang untuk Vercel; SISA-PEKERJAAN, KEPUTUSAN (tugas 12), AUDIT bagian 4, README.
11. [x] Pindai rahasia: berkas terlacak/diff/untracked hanya placeholder (ganti-sandi, minimal-12-karakter,
   db.contoh.cloud, token uji). Riwayat: sandi fixture tes "Kuda..." di aa0b9df/e33e307 (dihapus cb50095), tidak
   sama dengan .env.local.
12. [x] Gerbang akhir: lint 0, typecheck 0, npm test 299/299 (24 berkas, MySQL), test:e2e 18/18 (driver lokal),
   build tanpa DATABASE_URL 0. MySQL dimatikan lagi; tidak ada server tersisa. Tidak ada commit (Bas yang push).

## Lingkungan
MySQL Laragon (mulai/stop sendiri, lihat HANDOFF-qa-demo.md). DB dev inapr_web, tes inapr_web_test, e2e inapr_web_e2e.

## Aturan keras
CLAUDE.md: tanpa git add/commit/push; hanya folder web; teks Indonesia; zod; tanpa rahasia di repo.

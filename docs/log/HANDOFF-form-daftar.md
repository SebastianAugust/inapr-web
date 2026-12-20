# HANDOFF: form-daftar tidak boleh bergantung pada JS agar terlihat

STATUS: SELESAI (2026-12-21). lint, typecheck, vitest (255 lulus, 47 dilewati), e2e 52, build lulus. BELUM DEPLOY; menunggu jawaban user.

## Aturan keras
Tanpa git commit/add/push/stash/reset. Hanya folder web. JANGAN deploy ke inapr-demo.vercel.app sebelum user menjawab ya.

## Langkah
1. [selesai] form-daftar.tsx: `opacity-0` selama `!dimuat` dihapus. Kini `data-dimuat="ya|belum"` pada `<ol>` (lewat prop baru
   PuzzleStack `data-dimuat`), dan kelas `pulih-draf` (globals.css, fade 0,4 ke 1, 250 ms, mati di reduced-motion) hanya bila draf
   sessionStorage memindahkan dari langkah 1. Keempat `<form>` diberi `method="post"` agar kirim sebelum hidrasi tidak menaruh data (email, nama) di URL.
2. [selesai] Audit pola serupa di src; hasil di docs/log/KEPUTUSAN.md (entri 2026-12-21).
3. [selesai] Tes: e2e/daftar-terlihat.spec.ts (project `daftar-terlihat` di playwright.config.ts); alur.spec.ts kini menunggu `data-dimuat="ya"`.
4. [selesai] lint, typecheck, test, test:e2e, build.
5. [menunggu user] Tanya user soal deploy.

## Perintah
E2E_DATABASE_URL=mysql://root@127.0.0.1:3306/inapr_web_e2e npx playwright test --project=daftar-terlihat --project=alur
npm run lint && npm run typecheck && npm test && npm run test:e2e && npm run build

## Lingkungan
MySQL Laragon (C:\laragon\bin\mysql\mysql-8.4.3-winx64\bin\mysqld.exe) dinyalakan agen hanya untuk e2e; matikan prosesnya (induk dan anak) di akhir.

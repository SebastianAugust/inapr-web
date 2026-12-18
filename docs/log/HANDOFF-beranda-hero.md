# HANDOFF: beranda hero (P3)

STATUS: SELESAI

## Langkah
1. [selesai] Baca P3.jpg baru (hero lengkap), E1, K1.
2. [selesai] `PetaHero` (gradien rose, kisi jigsaw, bayangan) menggantikan `PetaSiluet`: `src/components/peta/index.tsx`.
3. [selesai] `BagianHero` + animasi masuk aman (keyframes dari->ke, tanpa opacity:0 dasar): `src/components/publik/hero.tsx`, `hero.module.css`.
4. [selesai] `KartuHero` responsif (kanan atas desktop, kartu rose mobile): `src/components/publik/beranda.tsx`. `src/app/(publik)/page.tsx` memakai `BagianHero`.
5. [selesai] Cek visual 1440 vs P3.jpg dan 390 vs K1.jpg, rapikan posisi.
6. [selesai ditulis] Tes e2e `e2e/beranda-hero.spec.ts` (reducedMotion: reduce; h1, 2 tombol, kartu, peta terlihat + opacity 1) + daftarkan project di `playwright.config.ts`.
7. [selesai] Catat di `docs/log/KEPUTUSAN.md`. Jalankan lint, typecheck, test, test:e2e, build.

## Keputusan
- "Lihat direktori" disembunyikan di mobile (<640px) mengikuti K1 yang hanya menampilkan satu tombol.
- Mobile: urutan teks, peta, kartu acara (K1). Desktop: kartu absolut kanan atas, peta absolut di bawah hero.

## Aturan keras
Tanpa git commit/add/push. Hanya folder web. Teks Indonesia, tanpa emoji.

## Lingkungan
- MySQL Laragon dinyalakan manual (`C:\laragon\bin\mysql\mysql-8.4.3-winx64\bin\mysqld.exe --defaults-file=../my.ini`), root tanpa sandi. Matikan setelah selesai.
- Menjalankan e2e: `E2E_DATABASE_URL=mysql://root@127.0.0.1:3306/inapr_web_e2e npm run test:e2e` (lewat env, bukan berkas).
- Cek visual: `DATABASE_URL=mysql://root@127.0.0.1:3306/inapr_web npm run dev`.
## Hasil terakhir
lint, typecheck, test (252 lulus), test:e2e (22 lulus, termasuk 4 tes hero), build: semua OK.
MySQL, dev server, dan server e2e yang saya nyalakan sudah dimatikan.

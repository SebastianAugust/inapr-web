# HANDOFF · QA, responsif mobile, panduan deploy demo (tugas 11)

STATUS: SEDANG DIKERJAKAN (mulai 2026-12-18)

Prompt: rapikan mobile (K1, K2) di 390/768, aksesibilitas + axe, smoke Playwright alur utama (`test:e2e`),
halaman galat/kosong/memuat, performa dasar, README dari nol, docs/DEPLOY-DEMO.md generik, docs/log/SISA-PEKERJAAN.md.
Selesai bila lint, typecheck, test, test:e2e, build lulus.

## Langkah
1. [x] Mobile 390/768: audit Playwright ($S/qa/audit.mjs) 0 luapan; utilitas `sentuh` (area klik 44px tanpa ubah
   tata letak) + footer 44px di < lg; `gulir-x` + region fokus untuk tabel; /akun urutan K2 (tumpukan mobile
   terpisah, `lubangDariLg` di PuzzlePiece); bilah daftar sticky di detail kegiatan (K2); fakta kegiatan baris di mobile.
2. [~] axe 0 pelanggaran setelah perbaikan (BarisKelola aria-label -> awalan sr-only; region gulir). Belum jadi spec.
3. [ ] Smoke Playwright alur utama + skrip `test:e2e`
4. [ ] error.tsx / loading / keadaan kosong
5. [ ] Performa dasar (gambar, font, bundle klien publik)
6. [ ] README + DEPLOY-DEMO.md
7. [ ] SISA-PEKERJAAN.md, KEPUTUSAN, laporan

## Lingkungan
- MySQL Laragon dijalankan manual (lihat HANDOFF-anggota-email.md). DB dev `inapr_web`, tes `inapr_web_test`.
- Dev/E2E di port 3100. Hentikan hanya proses yang dimulai sendiri.

## Aturan keras
- Hanya folder web; tanpa git add/commit/stash/reset. .env.local tidak diubah. Teks UI Bahasa Indonesia, tanpa emoji.

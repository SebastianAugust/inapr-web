# HANDOFF · QA, responsif mobile, panduan deploy demo (tugas 11)

STATUS: SELESAI (2026-12-18)

Prompt: rapikan mobile (K1, K2) di 390/768, aksesibilitas + axe, smoke Playwright alur utama (`test:e2e`),
halaman galat/kosong/memuat, performa dasar, README dari nol, docs/DEPLOY-DEMO.md generik, docs/log/SISA-PEKERJAAN.md.
Selesai bila lint, typecheck, test, test:e2e, build lulus.

## Langkah
1. [x] Mobile 390/768: audit Playwright ($S/qa/audit.mjs) 0 luapan; utilitas `sentuh` (area klik 44px tanpa ubah
   tata letak) + footer 44px di < lg; `gulir-x` + region fokus untuk tabel; /akun urutan K2 (tumpukan mobile
   terpisah, `lubangDariLg` di PuzzlePiece); bilah daftar sticky di detail kegiatan (K2); fakta kegiatan baris di mobile.
2. [x] axe 0 pelanggaran (BarisKelola sr-only; region gulir); e2e/aksesibilitas.spec.ts (desktop+390, landmark/h1/lang).
3. [x] Playwright: playwright.config.ts, e2e/{server.mjs,lingkungan.ts,bantu.ts,halaman.ts,alur.spec.ts,
   aksesibilitas.spec.ts,responsif.spec.ts}; skrip test:e2e (build + playwright) dan test:e2e:ulang. DB uji *_e2e
   (E2E_DATABASE_URL atau turunan DATABASE_URL_TEST) dihapus-isi tiap jalan. LULUS 8/8 (alur 11 dtk, total ~5 mnt).
   Lokal: GRANT ALL ON inapr_web_e2e.* TO inapr_app@127.0.0.1 sudah dibuat (root Laragon).
   Ditemukan & diperbaiki: ::after `sentuh` menutupi tautan di dalam label (kini isolation + z-index -1).
4. [x] src/app/{error,global-error}.tsx, (publik)/error.tsx, admin/error.tsx, components/galat; MemuatAdmin sebagai
   fallback 16 halaman panel; Memuat aria-busy; keadaan kosong berita lainnya + publikasi beranda.
5. [x] e2e/performa.spec.ts: JS publik 191-221 KB gzip (anggaran 260), gambar /_next/image, font swap, head async.
   (lama) Performa dasar (gambar, font, bundle klien publik)
6. [x] README.md (bagian teknis), docs/DEPLOY-DEMO.md (generik + cron lama), .env.example E2E_DATABASE_URL.
   (lama) README + DEPLOY-DEMO.md
7. [x] docs/log/SISA-PEKERJAAN.md + KEPUTUSAN tugas 11.
   (lama) SISA-PEKERJAAN.md, KEPUTUSAN, laporan

## Lingkungan
- MySQL Laragon dijalankan manual (lihat HANDOFF-anggota-email.md). DB dev `inapr_web`, tes `inapr_web_test`.
- Dev/E2E di port 3100. Hentikan hanya proses yang dimulai sendiri.

## Aturan keras
- Hanya folder web; tanpa git add/commit/stash/reset. .env.local tidak diubah. Teks UI Bahasa Indonesia, tanpa emoji.

## Putaran akhir (2026-12-18)
- test:e2e penuh pertama: 4 gagal -> (a) bug a11y nyata: tautan "Unduh PDF" sertifikat di /akun aria-label tidak
  memuat teks terlihat (kini sr-only); (b) uji memakai anggota alur -> batas kode masuk; kini anggota contoh berbeda
  per spec (offset, tanpa *.e2e@). ESLint/tsconfig kini mengabaikan e2e/.hasil.
- "Muat kegiatan lainnya" (/kegiatan) 27px -> `sentuh` (muncul hanya bila kegiatan > 1 halaman).
## Hasil akhir
lint 0, typecheck 0, npm test 266/266 (20 berkas, dengan MySQL), npm run test:e2e 18/18 (~5 mnt),
build tanpa DATABASE_URL 0. DB dev sama dengan snapshot awal; admin uji dihapus; dev server dan MySQL dimatikan.
Tersisa: DB inapr_web_e2e (dibuat ulang tiap uji) dan GRANT-nya; folder e2e/.hasil (di-ignore).

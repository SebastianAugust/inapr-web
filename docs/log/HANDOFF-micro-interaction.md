# HANDOFF: micro-interaction dan percepatan animasi latar (situs publik)

STATUS: SELESAI (2026-12-19). Semua gerbang lulus: lint, typecheck, vitest 302, e2e 49, build. BELUM DEPLOY; menunggu keputusan user. MySQL yang dinyalakan agen sudah dimatikan.

## Aturan keras
Tanpa git commit/add/push/stash/reset. Hanya folder web. JANGAN deploy; tanya user dulu. Teks Indonesia, tanpa emoji.
Konten tidak boleh bergantung pada animasi/JS agar terlihat (tanpa opacity:0 di gaya dasar). Hormati prefers-reduced-motion.
Hanya transform + opacity, 150-400 ms. Tanpa library animasi baru. Tata letak, warna, teks tidak berubah.

## Butir dan status (kode sudah ada, belum diuji)
1. Tombol: utilitas `gerak-tombol` (globals.css) dipakai di tombol.tsx, hero.tsx, beranda.tsx, publik-shell.tsx, form-klaim.tsx.
2. Kartu puzzle: prop `kartu` di PuzzlePiece/PuzzleStack (puzzle.module.css `[data-kartu]`); dipakai di kegiatan/page.tsx (mendatang) dan publik/berita.tsx. Kelas ".pc" tidak ada di kode; padanannya `.keping`.
3. Peta hero: `src/components/peta/{kerangka-hero.tsx,peta.module.css,pusat.ts}`; data peta hanya per PULAU (bukan provinsi), jadi label = nama pulau. PetaPuzzle (/daftar) tidak diubah.
4. Navbar: utilitas `garis-nav` di publik-shell.tsx.
5. Muncul saat scroll: `src/components/gerak/muncul-saat-gulir.tsx` (dipasang di PublikShell) + `data-muncul=""` di PuzzlePiece dan 4 bagian beranda; CSS di globals.css.
6. Angka hitung: `src/components/gerak/angka-hitung.tsx`, dipakai di /tentang (`Angka hitung`, hanya jumlah anggota dan kegiatan).
7. Kolom isian: `kolom-isian` + `garis-fokus` di field.tsx (Input, Textarea, Select).
8. Titik berdenyut: `titik-denyut` di KartuHero (mode berikutnya) di beranda.tsx.
9. Latar: variabel `--durasi-melayang` di :root globals.css, lama 240s -> baru 160s; dipakai starfield.module.css.

## Rencana lanjutan (berurutan)
1. `npm run typecheck` (lulus terakhir kali) dan `npm run lint`; `npm test` (ada `pusat.test.ts` baru).
2. Tulis `e2e/gerak.spec.ts` + project `gerak` di playwright.config.ts: reducedMotion 'reduce' (elemen utama terlihat, tidak ada animasi berjalan via document.getAnimations()), JS mati (halaman terbaca), hover tombol, fokus keyboard peta (label muncul), axe beranda.
3. Catat di docs/log/KEPUTUSAN.md (nilai latar lama 240s -> baru 160s; data peta per pulau; durasi hitung 400ms; cadangan 6s; dll).
4. Jalankan lint, typecheck, test, test:e2e, build. Lihat tampilan lewat screenshot Playwright bila perlu.
5. Laporkan per butir, tanya user soal deploy ke https://inapr-demo.vercel.app (JANGAN deploy sendiri).

## Perintah
E2E_DATABASE_URL=mysql://root@127.0.0.1:3306/inapr_web_e2e npx playwright test --project=gerak
npm run lint && npm run typecheck && npm test && npm run test:e2e && npm run build

## Lingkungan
MySQL Laragon dinyalakan agen (mysqld.exe, PID 27024, port 3306, root tanpa sandi). MATIKAN di akhir (taskkill /PID 27024).
Python tidak ada di shell; edit file CRLF lewat skrip node di scratchpad (normalisasi CRLF) atau tool Edit.

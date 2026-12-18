# HANDOFF: halaman publik macet "MEMUAT..."

STATUS: SELESAI (perbaikan + pemeriksaan lulus; BELUM DEPLOY, menunggu keputusan user)

## Temuan sejauh ini (diverifikasi, bukan tebakan)
- "MEMUAT..." = komponen `Memuat` (`src/components/publik/index.tsx`), dipakai sebagai fallback `<Suspense>` di semua halaman publik.
- Isi sebenarnya SUDAH ada di HTML respons (`<div hidden id="S:1">`), tetapi baru tampil setelah skrip inline React `$RC("B:1","S:1")` jalan, yang juga bergantung pada `requestAnimationFrame`.
- Uji Chrome terhadap https://inapr-demo.vercel.app/ (skrip di scratchpad): normal OK; JS mati -> pemuat tetap + konten tersembunyi; rAF tak jalan (tab latar) -> sama.
- CSP (next.config.ts) sudah `script-src 'self' 'unsafe-inline'`: skrip inline TIDAK diblokir CSP. Tidak ada pelanggaran CSP tertangkap di live.
- Hero: CSS aman (tanpa opacity:0 dasar).

## Rencana
1. Baca docs CSP Next 16 (node_modules/next/dist/docs). 2. Reproduksi di build produksi lokal (butuh MySQL Laragon, DB *_e2e).
3. Perbaikan: pemuat hilang lewat CSS (animasi berbatas waktu) + konten terbaca tanpa JS. 4. Tes e2e `e2e/beranda-memuat.spec.ts`.
5. lint, typecheck, test, test:e2e, build. 6. Catat KEPUTUSAN.md. 7. JANGAN deploy; tanya user.

## Aturan keras
Tanpa git commit/add/push/stash/reset. Hanya folder web. Teks Indonesia, tanpa emoji. Jangan deploy.

## Yang sudah diubah
- src/app/globals.css (cadangan CSS), src/components/publik/index.tsx (data-pemuat), e2e/beranda-memuat.spec.ts, playwright.config.ts (project baru), docs/log/KEPUTUSAN.md.
- 4 tes project beranda-memuat lulus. Tampilan tanpa JS sudah dicek visual (terbaca, isi di bawah footer).

## Lingkungan
- MySQL Laragon yang dinyalakan agen sudah dimatikan; tidak ada server tersisa.
- Jalankan ulang: E2E_DATABASE_URL=mysql://root@127.0.0.1:3306/inapr_web_e2e npx playwright test --project=beranda-memuat

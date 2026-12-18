# HANDOFF · design system

STATUS: SELESAI (2026-12-17)

## Yang selesai (path)
1. Token: `src/app/globals.css` (`@theme static`: warna spek + turunan, font, skala huruf, radius, bayangan keras; `--ruang-*`, `--latar-publik`, utilitas `eyebrow`/`wadah`, cincin fokus global, reduced-motion). Font Space Grotesk + IBM Plex Mono via next/font di `src/app/layout.tsx`.
2. UI `src/components/ui/`: `tombol.tsx` (utama/outline/teks/bahaya x permukaan terang/gelap, `TombolTautan`), `pil.tsx` (+`Lencana`), `field.tsx` (Input, Textarea, Select, KotakCentang, Radio, GrupPilihan), `unggah-berkas.tsx` (klien: tarik-lepas, validasi jenis/ukuran, pratinjau), `indikator-langkah.tsx` (+`DaftarLangkah`), `kartu.tsx`, `tabel.tsx`, `dialog.tsx` (`<dialog>` asli), `toast.tsx` (provider + `useToast`), `pagination.tsx`, `ikon.tsx`, `index.ts`. Konstanta unggah: `src/lib/unggah.ts`.
3. Puzzle `src/components/puzzle/` (`puzzle.tsx`, `puzzle.module.css`): `PuzzlePiece`, `PuzzleStack` (props: keping, `tonjolanDi`, `posisiTonjolan` kiri/kanan/tengah/bergantian, `sudutBawaan`, per keping `tonjolan`/`sudut`/`warna`/`rapat`).
4. Starfield `src/components/starfield/` (ubin SVG data-URL, CSS saja).
5. Peta `src/components/peta/` (`PetaPuzzle`, `SOROTAN_LANGKAH`, `data.ts` hasil `npm run peta:buat` = `scripts/buat-peta.mjs`).
6. Shell `src/components/layout/`: `PublikShell` (+`nav-mobile.tsx`), `AdminShell` (+`admin-sidebar.tsx`), `AnggotaShell`, `Logo`. Isi menu/footer: `src/lib/navigasi.ts`. `src/app/(publik)/layout.tsx` memakai PublikShell.
7. 404: `src/app/not-found.tsx` (G10, tanpa peta).
8. Galeri: `src/app/dev/komponen/page.tsx` + `n8/`, `admin/`, `anggota/`; penjaga `src/app/dev/hanya-dev.ts`.
9. Tes kontras: `src/components/ui/kontras.test.ts`.

## Bukti perbandingan (docs/log/bukti-design-system/)
- `n8-berdampingan.png` (kiri desain, kanan implementasi, 1440), `n8-keping-dekat.png`, `n8-sambungan-4x.png` (celah 7px, tanpa bayangan di lubang), `g10-berdampingan.png`, `k1-mobile-dan-menu.png` (390px, menu terbuka).
- Bentuk kepala tonjolan mengikuti path spek (sedikit lebih lonjong dari screenshot; spek menang).

## Hasil verifikasi terakhir
- `npm run lint`: bersih. `npm run typecheck`: lulus. `npm test`: 2 berkas, 30 tes lulus.
- `npm run build`: lulus (`/`, `/_not-found`, `/dev/komponen/**` statis). Di `next start`: `/dev/**` 404, HTML dan RSC tanpa isi galeri.
- Urutan `next dev` lalu `next build` diuji: tetap lulus.
- Pemeriksaan visual memakai Chrome headless + CDP (skrip sementara di scratchpad, tidak masuk repo).

## Belum / langkah berikutnya
1. Kompresi gambar di peramban (target ~1 MB, `TARGET_KOMPRESI_BYTE`) untuk UnggahBerkas: kerjakan bersama formulir pendaftaran.
2. Aset logo resmi: ganti isi `src/components/layout/logo.tsx` (dan logo di `admin-shell.tsx`).
3. Peta besar bergaya siluet gelap untuk hero beranda (P3) belum ada; `PetaPuzzle` sekarang gaya rose untuk formulir.
4. Dekorasi keping samar di kanan atas B1 belum dibuat (bagian halaman ringkasan).
5. Halaman nyata (beranda, daftar, admin) memakai shell ini; admin dan anggota tetap wajib cek sesi di server.

## Keputusan
Lihat `docs/log/KEPUTUSAN.md` bagian "2026-12-17 · Design system" (token static, turbopack vs CSS Module, gradien digelapkan demi AA, penjaga /dev, tabrakan kelas Tailwind, dll).

## Lingkungan
Semua server dev/start yang dijalankan sesi ini sudah dihentikan. Tidak ada DB dipakai. `.next/` berisi build terakhir.

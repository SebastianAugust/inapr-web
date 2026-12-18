# HANDOFF · daftar webinar, kehadiran, kartu PDF, sertifikat, verifikasi

STATUS: SELESAI (2026-12-18). Lint bersih, typecheck lulus, npm test 227 lulus, build lulus, e2e 59/59.

Prompt (ringkas): N4 `/kegiatan/[slug]/daftar` (nama+email, kenali anggota aktif, simpan pendaftar_kegiatan, email
konfirmasi M2); B3 `/admin/kehadiran` (pilih kegiatan, tandai hadir satu/massal, ekspor CSV); N6 `/sertifikat/klaim`
(HANYA anggota aktif DAN hadir; galat jelas: bukan anggota, belum hadir, sudah terbit; kode unik sulit ditebak); PDF
server pdf-lib/react-pdf tanpa Chromium, font Space Grotesk tersemat, kartu N5 (nomor, nama, berlaku, foto bila ada, QR)
dan sertifikat (nama, kegiatan, tanggal, kode, QR); H3 `/sertifikat/[kode]` (hanya nama, kegiatan, tanggal, keabsahan;
tidak ada = "tidak ditemukan" tanpa detail); anggota masuk bisa unduh kartu + sertifikat; tes aturan klaim + keunikan kode.
Selesai kalau: alur daftar webinar -> sertifikat terunduh + terverifikasi e2e, PDF benar di pembaca PDF, build lulus.

## Rencana (urut)
1. Dependency: pdf-lib, @pdf-lib/fontkit, qrcode; font TTF Space Grotesk + IBM Plex Mono di `src/assets/fonts` (OFL).
2. Migrasi 0003: pendaftar_kegiatan + institusi, telepon, sudah_telegram (board N4/B3).
3. Logika murni + tes: kode sertifikat (SERT- + base32 Crockford acak), aturan klaim, skema zod daftar webinar.
4. Server: daftar webinar (transaksi, kuota, unik per email), kehadiran (tandai, massal, terbitkan), klaim, PDF.
5. Halaman N4, B3, N6, H3 + rute unduh PDF (`/akun/kartu`, `/akun/sertifikat/[kode]`) + email konfirmasi.
6. Tes MySQL klaim (3 galat) + keunikan kode; lint, typecheck, test, build; e2e dev; cek PDF; KEPUTUSAN; SELESAI.

## Sudah selesai
- Langkah 1: dependency pdf-lib, @pdf-lib/fontkit, qrcode (+@types/qrcode); font TTF + OFL di `src/assets/fonts`.
- Langkah 2: skema + `drizzle/0003_sertifikat.sql` (pendaftar_kegiatan.institusi/telepon/sudah_telegram,
  anggota.kode_verifikasi unik). BELUM dijalankan ke DB dev (jalankan `npm run db:migrate` saat MySQL menyala).
- Logika murni + tes: `src/lib/sertifikat/aturan.ts` (+ aturan.test.ts, 16 tes lulus).
- PDF: `src/lib/pdf/{dasar,kartu,sertifikat}.ts` + `pdf.test.ts` (lulus). Render cek: pypdfium2 di scratchpad
  (`python -I <scratchpad>/tools/render.py in.pdf out.png 2`); hasil mirip N5.
- Server: `src/lib/sertifikat/{layanan,kirim,respons}.ts`; email lampiran di `src/lib/email.ts`; template
  `src/emails/kegiatan.ts` (M2 konfirmasi webinar, M3 sertifikat). AKSI_AUDIT + kalimat B10 ditambah.
- Halaman: N4 `(publik)/kegiatan/[slug]/daftar/*`, ICS `kegiatan/[slug]/kalender`, N6 `(publik)/sertifikat/klaim/*`,
  H3 `(publik)/sertifikat/{page,[kode]/page,form-verifikasi}`, unduh token `sertifikat/unduh`, cek kartu
  `(publik)/anggota/cek/[kode]`, `(anggota)/akun/{kartu,sertifikat/[kode]}/route.ts`, B3 `admin/(panel)/kehadiran/*`.
- next.config: outputFileTracingIncludes font. tsc + eslint bersih (berkas baru).

- Tes MySQL `src/lib/sertifikat/sertifikat.test.ts` (11 tes) lulus. B4 "Nomor sertifikat" = SERT-[KODE ACAK].
- Data contoh `src/db/contoh.ts`: kode sertifikat contoh SERT-7K2M9QXA4B; DB dev: migrasi 0003 diterapkan dan
  baris sertifikat contoh diganti kodenya (SERT-20261121001 -> SERT-7K2M9QXA4B).
- lint bersih, typecheck lulus, `npm test` 227 lulus, build lulus (font terlacak di nft rute PDF).

- E2E dev 3100 lulus 59/59 (N4 anggota/umum/kedaluwarsa/daftar ulang, M2, ICS, B3 saklar + massal + filter +
  CSV + terbitkan, N6 tiga galat + kedaluwarsa + terbit + sudah terbit, unduh token + token rusak 410, M3 + lampiran,
  H3 sah/tidak ditemukan, /akun/kartu, /akun/sertifikat milik sendiri/orang lain, /anggota/cek, 390px tanpa luber).
  PDF hasil e2e dirender pdfium dan teksnya terbaca. Data uji dibersihkan; jumlah baris DB dev sama dengan sebelum e2e.
- Poles kecil setelah e2e: ukuran judul kartu N4, pratinjau sertifikat 3 baris, label "Hadir/Belum hadir" di HP (B3).
- KEPUTUSAN.md bagian tugas 9 ditulis.

## Belum (lanjutan di luar tugas ini)
- Lampirkan kartu anggota PDF + surat sambutan di email persetujuan; daftar sertifikat di halaman /akun (tugas area
  anggota; `sertifikatAnggota()` dan rute unduh sudah ada).

## Cara tes ulang
`npm run lint`, `npm run typecheck`, `npm test` (butuh MySQL + DATABASE_URL_TEST), `npm run build`.

## Kondisi lingkungan
MySQL Laragon mati secara bawaan; untuk tes jalankan
`C:/laragon/bin/mysql/mysql-8.4.3-winx64/bin/mysqld.exe --defaults-file=C:/laragon/bin/mysql/mysql-8.4.3-winx64/my.ini`
dan matikan lagi dengan `mysqladmin -u root shutdown`.

## Aturan keras
CLAUDE.md: tanpa git add/commit, hanya folder web, teks Indonesia tanpa emoji, placeholder [..] dibiarkan.

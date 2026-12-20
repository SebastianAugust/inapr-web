# Sisa pekerjaan dan ringkasan keputusan (per 2026-12-18, setelah tugas 12)

Ringkasan untuk serah terima. Rincian setiap keputusan (dengan alasan) ada di `docs/log/KEPUTUSAN.md`; cara
menjalankan lokal di `README.md`; deploy demo Vercel di `docs/DEPLOY-DEMO.md`; audit serverless di
`docs/log/AUDIT-DEPLOY.md`.

## Status

Semua board di `docs/DESIGN-SPEC.md` sudah dibuat: halaman publik (G1-G9), pendaftaran anggota (N1-N3, N7, N8),
daftar webinar (N4), klaim dan verifikasi sertifikat (N5, N6, H3), area anggota (H1, H2, H4), panel admin (A1-A5,
B1-B11), email (M1-M3), responsif (K1, K2). Gerbang mutu: lint, typecheck, vitest (termasuk tes MySQL), Playwright
(`npm run test:e2e`: alur utama, axe, responsif 390/768, performa) dan build lulus.

## Keputusan utama (ringkas)

- **Stack**: Next 16 App Router (`cacheComponents`, proxy, server actions), MySQL + Drizzle, zod, Tailwind 4 dengan
  token desain di `globals.css`. Tanpa layanan pihak ketiga selain SMTP.
- **Data**: waktu disimpan UTC, tanggal kalender (berlaku_sampai) Asia/Jakarta. Status keanggotaan diturunkan dari
  tanggal saat dibaca (tidak ada kolom status yang bisa basi). Nomor anggota/invoice/sertifikat berurutan per hari dan
  aman bersamaan (diuji MySQL).
- **Auth**: admin dengan kata sandi (bcrypt, A1-A5, peran admin/superadmin); anggota tanpa kata sandi (tautan +
  kode 6 digit lewat email, H1). Semua halaman admin dan anggota dijaga di server. Pembatas laju di tabel
  `batas_laju` (dibagi semua instance).
- **Berkas**: `src/lib/storage` dengan driver `lokal` (`UPLOAD_DIR`, pengembangan/e2e) atau `blob` (Vercel Blob
  private). Jenis dicek dari magic bytes; berkas selalu dialirkan lewat rute aplikasi yang memeriksa sesi, URL blob
  tidak pernah ke browser. Di Vercel maks 4 MB per berkas dan 4,3 MB foto + bukti.
- **Email**: driver `console` (pengembangan) atau `smtp`; template tabel inline + versi teks; kartu dan surat sambutan
  PDF dilampirkan saat disetujui.
- **Cron**: `GET`/`POST /api/cron/pengingat` dengan Bearer `CRON_SECRET`, idempoten; `vercel.json` menjadwalkan
  harian 01.00 UTC (08.00 WIB).
- **Deploy (tugas 12)**: target demo Vercel + MySQL online (TLS, `DB_POOL_MAX` 3). Validasi env produksi saat server
  mulai (`src/instrumentation.ts`), build tidak butuh database, migrasi/seed dari laptop (seed menolak host
  non-lokal tanpa `ALLOW_REMOTE_SEED=ya`). `maxDuration` di route/halaman pembuat PDF.
- **QA (tugas 11)**: utilitas `sentuh` (area sentuh 44px tanpa mengubah tata letak), `gulir-x` (wadah tabel yang bisa
  difokus dan digulir), tumpukan keping `/akun` versi mobile sesuai K2, bilah "Daftar" lengket di detail kegiatan
  mobile, error boundary ramah (publik, admin, global), keadaan memuat admin, uji Playwright dengan database `*_e2e`.

## Belum / perlu keputusan pengurus

1. **Data asli pengganti placeholder** (sengaja dibiarkan sesuai aturan proyek): `[EMAIL RESMI]`, `[TELEPON]`,
   `[ALAMAT SEKRETARIAT]`, `[TAHUN]`, nama/jabatan pengurus dan pembicara, teks final privasi, deskripsi kegiatan
   contoh. Rekening pembayaran diisi lewat `/admin/pengaturan` (kosong = tampil `[Nama bank]`).
2. **Logo resmi**: `src/app/icon.svg` dan teks "INAPR" di navigasi masih sementara; gambar OG juga.
3. **Hosting**: Vercel dipilih untuk demo (`docs/DEPLOY-DEMO.md`). Yang masih perlu dipilih/dibuat pengurus: penyedia
   MySQL online, domain (atau domain `vercel.app`), SMTP + SPF/DKIM domain, cadangan database. Belum pernah dicoba
   di Vercel sungguhan (diuji lokal dengan `next start`, driver blob dengan SDK tiruan dan token palsu).
4. **Skala**: pembatas laju di database bersifat perkiraan (bukan atomik); cukup untuk demo. Untuk lalu lintas besar
   pertimbangkan Redis/KV. Total koneksi DB = instance x `DB_POOL_MAX`.
5. **Berkas lama**: tidak ada alat pemindah berkas dari `./storage` ke Blob; demo memakai database baru.
6. **Data lama**: impor anggota dari sistem lama belum dijalankan untuk skema baru (catatan lama di
   `docs/IMPOR-ANGGOTA-LAMA.md`, versi feat/integrasi).
7. **Aksesibilitas manual**: axe otomatis bersih, tetapi uji pembaca layar (NVDA/TalkBack) dan zoom 200% belum
   dilakukan. Placeholder "Universitas, lembaga, atau perusahaan" terpotong di lebar 390 (kosmetik).
8. **Uji di perangkat nyata** (iOS Safari, Android Chrome) belum; Playwright memakai Chrome desktop dengan viewport
   mobile.
9. **Pemantauan**: belum ada pelaporan galat terpusat; galat dicatat ke log server (error boundary menampilkan kode
   digest untuk dicocokkan dengan log).
10. **Node**: `engines` `>=22.18` (skrip pengembangan); produksi cukup Node >= 20.9, disarankan 22 LTS.
11. **Batas waktu kueri**: mysql2 pool belum punya batas waktu kueri; kalau DB tidak menjawab, pemuat bisa tetap tampil.

## Cara memastikan kondisi

```
npm run lint && npm run typecheck && npm test && npm run test:e2e && npm run build
```
`npm test` dan `npm run test:e2e` butuh MySQL menyala dan `DATABASE_URL_TEST` (atau `E2E_DATABASE_URL`).

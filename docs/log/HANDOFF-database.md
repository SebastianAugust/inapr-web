# HANDOFF · database (skema, domain, seed)

STATUS: SELESAI (2026-12-17)

## Yang selesai (path)
1. Skema `src/db/schema.ts` (16 tabel + indeks/FK) dan migrasi `drizzle/0000_awal.sql`. Sudah diterapkan ke `inapr_web`.
   `drizzle-kit generate` melaporkan "No schema changes".
2. Domain `src/lib/domain/`:
   - `tanggal.ts` (kalender WIB, tambahBulan, selisihHari)
   - `keanggotaan.ts` (hitungBerlakuSampai, hitungPerpanjangan, statusAnggota)
   - `nomor-anggota.ts` (formatNomorAnggota, uraiNomorAnggota, buatNomorAnggota(tx, waktu))
   - `index.ts`
   Transaksi dengan ulang-deadlock ada di `src/db/transaksi.ts`.
3. Tes:
   - `src/lib/domain/keanggotaan.test.ts`: 31 Jan, kabisat, WIB vs UTC, batas status, contoh B5.
   - `src/lib/domain/nomor-anggota.test.ts`: format, plus 7 tes MySQL (2 bersamaan dengan dan tanpa baris counter,
     20 bersamaan, reset harian, WIB, rollback, batas 999).
   - `src/db/transaksi.test.ts`.
4. Seed:
   - `src/db/seed.ts` mengisi pengaturan, admin awal (bcryptjs) dan contoh; `--tanpa-contoh` tersedia.
   - `src/db/contoh.ts` berisi data board.
   - `src/lib/pengaturan.ts` berisi nilai awal, `src/lib/sandi.ts` berisi hash/cek sandi.
5. Koneksi dan env:
   - `src/db/index.ts`: buatDb/getDb/closeDb, pool timezone Z.
   - `src/lib/env.ts`: getDatabaseUrl(), ADMIN_AWAL_NAMA.
   - `.env.example`: DATABASE_URL_TEST, ADMIN_AWAL_NAMA.
   - `vitest.config.mts` hanya membaca DATABASE_URL_TEST dari .env.local.
6. Dokumen: `docs/DATABASE.md` (Laragon, migrasi, seed, tes), `docs/log/KEPUTUSAN.md` (bagian Database).
   Dependency baru: bcryptjs.

## Hasil verifikasi (2026-12-17)
- `npm run db:migrate` lulus di MySQL Laragon 8.4.3 (`inapr_web`), dan menjalankannya ulang tetap aman.
- `npm run db:seed` dijalankan 2x: 24 anggota, 24 pembayaran, 8 kegiatan, 8 pendaftar, 1 sertifikat, 5 berita,
  5 publikasi, 9 pengaturan, tanpa duplikat. Counter sudah melewati nomor contoh.
- Admin awal diuji di `inapr_web_test`: dibuat sebagai superadmin dengan hash $2b$12 yang cocok, run kedua tidak
  mengubahnya, dan sandi pendek ditolak. Baris uji sudah dihapus.
  Di `inapr_web` admin awal BELUM dibuat karena env admin belum ada.
- `npm run lint` bersih. `npm run typecheck` lulus. `npm run build` lulus.
- `npm test`: 55 lulus + 7 dilewati tanpa DATABASE_URL_TEST; 62/62 lulus dengan DATABASE_URL_TEST.

## Yang perlu dilakukan Bas
1. Tambah ke `.env.local`: `DATABASE_URL=.../inapr_web`, `DATABASE_URL_TEST=.../inapr_web_test`, `ADMIN_AWAL_EMAIL`,
   `ADMIN_AWAL_PASSWORD`, `ADMIN_AWAL_NAMA` (contoh di docs/DATABASE.md). Variabel lama DB_* tidak dipakai lagi.
2. `npm run db:seed` untuk membuat admin awal.
3. Konfirmasi aturan perpanjangan untuk anggota yang sudah kedaluwarsa (KEPUTUSAN.md, butir ASUMSI).

## Langkah berikutnya (tugas lain)
- Pembacaan pengaturan bertipe (zod) dan halaman Pengaturan (B4).
- Alur persetujuan memakai jalankanTransaksi + buatNomorAnggota + hitungBerlakuSampai + log_audit, dengan email
  dikirim setelah commit.
- Kode sertifikat SERT-TTTTBBHHNNN memakai counter_nomor jenis "sertifikat" (pola sama dengan buatNomorAnggota).
- Cron pengingat memakai statusAnggota + pengingat_terkirim (unik per berlaku_sampai).

## Lingkungan
- Laragon MySQL: database baru `inapr_web` (berisi seed contoh) dan `inapr_web_test` (berisi migrasi dan pengaturan;
  baris counter uji 2099 sudah dibersihkan). DB lama `inapr` tidak disentuh. Tidak ada server/proses yang tertinggal.
- Agen menjalankan perintah DB dengan URL yang dirakit dari DB_* .env.local ke berkas scratchpad (bukan repo).

## Aturan keras
Tidak boleh commit atau push. .env.local tidak diubah agen. DB lama `inapr` tidak boleh disentuh.

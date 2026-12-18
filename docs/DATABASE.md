# Database (MySQL + Drizzle)

Skema ada di `src/db/schema.ts` dan migrasinya di `drizzle/` (ikut di-commit). Koneksi dibuat di `src/db/index.ts`
(`getDb()`, pool mysql2 dari `DATABASE_URL`). Semua waktu disimpan dalam UTC, sedangkan tanggal kalender seperti
`berlaku_sampai` disimpan menurut Asia/Jakarta.

## 1. Membuat database di Laragon

Laragon bawaan memakai MySQL di `127.0.0.1:3306` dengan user `root` tanpa kata sandi. Buka **Laragon > Database**
(HeidiSQL), atau jalankan `mysql -u root` dari **Terminal** Laragon, lalu:

```sql
CREATE DATABASE inapr_web CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
-- opsional, untuk tes MySQL (`npm test`):
CREATE DATABASE inapr_web_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- user aplikasi (lewati bila sudah punya). Ganti sandinya.
CREATE USER IF NOT EXISTS 'inapr_app'@'127.0.0.1' IDENTIFIED BY 'ganti-sandi';
GRANT ALL PRIVILEGES ON inapr_web.* TO 'inapr_app'@'127.0.0.1';
GRANT ALL PRIVILEGES ON inapr_web_test.* TO 'inapr_app'@'127.0.0.1';
```

Jangan memakai database `inapr` milik aplikasi lama: tabelnya berbeda dan tidak dipakai lagi.

## 2. Isi `.env.local`

```
DATABASE_URL=mysql://inapr_app:ganti-sandi@127.0.0.1:3306/inapr_web
DATABASE_URL_TEST=mysql://inapr_app:ganti-sandi@127.0.0.1:3306/inapr_web_test
ADMIN_AWAL_EMAIL=email-anda@domain
ADMIN_AWAL_PASSWORD=minimal-12-karakter
ADMIN_AWAL_NAMA=Nama Anda
```

Pakai `127.0.0.1`, bukan `localhost`. Karakter khusus di kata sandi (`@ : / # ?`) harus di-encode URL
(mis. `@` menjadi `%40`).

## 3. Migrasi dan seed

```
npm run db:migrate     # menerapkan drizzle/*.sql yang belum diterapkan
npm run db:seed        # pengaturan awal, admin awal, data contoh dari board desain
```

- Seed aman dijalankan berulang: baris yang sudah ada tidak diubah. Nilai pengaturan yang sudah diubah admin dan
  kata sandi admin yang sudah ada juga tidak ditimpa.
- Produksi: `npm run db:seed -- --tanpa-contoh` (data contoh juga selalu dilewati bila `NODE_ENV=production`).
  Setelah admin awal dibuat, hapus `ADMIN_AWAL_PASSWORD` dari env.

Data contoh (board B5, B6, G2, G4, G5, G6) mencakup:
- 17 anggota disetujui, antara lain `20261210001` Anindya Putri (aktif), Dewi Lestari dan Hana Safitri (segera
  berakhir per Des 2026), serta Fajar Nugroho (kedaluwarsa).
- 7 pendaftaran yang menunggu.
- 8 kegiatan (dibuka, penuh, draf, selesai).
- Satu sertifikat `SERT-20261121001`.
- 5 berita dan 5 publikasi.

## 4. Mengubah skema

1. Ubah `src/db/schema.ts`.
2. `npm run db:generate -- --name nama-perubahan` (membuat `drizzle/NNNN_nama-perubahan.sql`; periksa isinya).
3. `npm run db:migrate`.
4. Commit berkas schema beserta folder `drizzle/`. Jangan mengubah migrasi yang sudah diterapkan di server.

## 5. Tes

`npm test` menjalankan tes unit. Bila `DATABASE_URL_TEST` diisi, tes MySQL di
`src/lib/domain/nomor-anggota.test.ts` ikut berjalan. Tes itu memigrasi database uji, menerbitkan nomor anggota
secara bersamaan, lalu membersihkan baris counter uji (tanggal 2099). Nama database uji wajib berakhiran `_test`.

## Catatan

- Nomor anggota diterbitkan dengan `jalankanTransaksi(db, (tx) => buatNomorAnggota(tx, waktu))` di transaksi yang
  sama dengan persetujuan. Deadlock MySQL diulang otomatis.
- Token rahasia (kode masuk, tautan masuk, sesi, reset sandi) hanya disimpan sebagai hash SHA-256.

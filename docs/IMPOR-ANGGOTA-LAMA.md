# Impor anggota lama (R5)

Memasukkan daftar anggota lama (sumber: `inapr.org/memberlist_files/sheet001.htm`, 348 baris) ke tabel `members`. Dokumen ini TIDAK memuat data. CSV berisi data pribadi dan disimpan hanya di `rebuild\data\` (di luar repo); jangan di-commit.

## Alur
1. Hasilkan CSV (sekali pakai): `node scripts/parse-legacy-members.mjs` -> `rebuild\data\members-legacy-private.csv`, `members-legacy-public.csv`, `laporan-migrasi.md`.
2. Tinjau `laporan-migrasi.md` (duplikat, nomor ganda, baris tanpa nomor, konflik).
3. Pastikan migrasi skema sudah jalan (`npm run db:migrate`) dan `.env.local` mengarah ke DB yang dimaksud.
4. Dry-run (default, tidak menulis): `npm run import:legacy -- ..\rebuild\data\members-legacy-private.csv`. Tambahkan `--offline` untuk validasi berkas tanpa DB.
5. Backup DB, lalu apply (dijalankan manusia, item T14): `npm run import:legacy -- <csv> --apply`.
6. Bila DB_HOST bukan 127.0.0.1/localhost, skrip menolak kecuali `--yes-i-am-sure`.

## Perilaku
- Satu transaksi; gagal di tengah = rollback total. Idempoten: baris yang sudah ada (nomor+nama atau nama normalisasi) dilewati, jalan kedua menambah 0.
- Baris ditulis: status `Active`, `tampil_di_publik=1`, email/institusi/tahun_daftar/member_id NULL.
- Konflik (nomor dipakai nama lain; nama kembar dengan nomor berbeda) tidak ditambah kecuali `--allow-conflicts`.
- Ringkasan masuk `audit_log` (aksi `import_legacy_members`, hanya jumlah). Nomor tidak pernah dicetak penuh atau dicatat.

## Konflik
Catatan R14 (dokumen saja; perilaku skrip impor TIDAK diubah). Nomor baris merujuk ke baris data di `laporan-migrasi.md`
(di luar repo); nama dan nomor sengaja tidak ditulis di sini.
- Baris yang dilewati skrip (konflik/duplikat) **TIDAK diimpor** sampai ditinjau manusia. Jangan memakai `--allow-conflicts`
  untuk "membereskan" daftar ini.
- Menunggu konfirmasi **pengurus lama**:
  - dua pasangan **nomor ganda** (satu nomor dipakai dua nama): baris **80/255** dan **96/208**;
  - satu pasangan **nama kembar dengan nomor berbeda**: baris **250/337**.
- `--apply` (item T14) dijalankan **hanya setelah** ketiga pasangan itu dikonfirmasi dan keputusan dicatat (mis. di
  `laporan-migrasi.md`). Setelah dikonfirmasi: perbaiki CSV privat sesuai keputusan, ulangi dry-run, baru apply.

## Risiko
- Data bertanggal April 2020; mungkin usang. Nama bergelar bisa lolos dari deteksi kembar (heuristik).
- Seluruh nama tampil publik (disetujui mentor); nomor keanggotaan tetap privat dan tidak ada di API publik. Verifikasi `GET /api/public/members` hanya mengembalikan `nama`/`institusi`.
- CSV privat bocor = kebocoran data pribadi; hapus salinan setelah impor selesai.

## Rollback
Sebelum apply: backup (`mysqldump`). Setelah apply, bila perlu mengembalikan: pulihkan backup, atau hapus baris impor:
`DELETE FROM members WHERE member_id IS NULL AND email IS NULL AND nomor_keanggotaan_lama IS NOT NULL OR (member_id IS NULL AND email IS NULL AND status='Active' AND created_at >= '<waktu-awal-impor>');`
Periksa dengan `SELECT COUNT(*)` dengan kondisi sama dulu; pastikan tidak ada anggota baru terdaftar sejak impor.

## Status verifikasi
Parser, validasi, perencanaan duplikat, dan dry-run offline sudah dijalankan; tes terhadap DB (dry-run DB, `--apply`, idempotensi, API publik) TIDAK DIJALANKAN karena MySQL tidak tersedia.

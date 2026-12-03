# Runbook operasi harian

Untuk pengurus/pengembang yang memegang akses server. Perintah `npm run …` dijalankan di folder app (lokal: `C:\codes\INAPR\web`;
produksi: folder app Hostinger lewat SSH) dengan variabel `DB_*` yang benar (`.env.local` atau variabel lingkungan).
Hosting masih DRAF — sesuaikan setelah `docs/DEPLOY-HOSTINGER.md` diverifikasi. Jangan pernah menempel password ke chat,
tiket, atau berkas yang di-commit.

## 1. Akun admin

| Tugas | Cara |
| --- | --- |
| Membuat admin pertama / darurat | `npm run admin:create` (prompt email, nama, peran, kata sandi 2× tersembunyi) |
| Membuat akun pengurus biasa | Panel `/admin/akun` → "Buat akun admin" (superadmin). Password sementara tampil **sekali**; serahkan lewat kanal aman, minta segera diganti di `/admin/kata-sandi` |
| Lupa kata sandi | Superadmin: `/admin/akun/<id>` → reset (password sementara). Tanpa superadmin aktif: `npm run admin:create -- --reset-password <email>` (juga mencabut semua sesi + membuka kunci) |
| Akun terkunci (5× gagal) | Tunggu 15 menit (terbuka sendiri), atau `npm run admin:unlock -- <email>` |
| Pengurus berhenti | `/admin/akun/<id>` → Nonaktifkan (semua sesinya langsung dicabut). Jangan hapus baris (jejak audit) |
| Curiga sesi dicuri | `/admin/akun/<id>` → Cabut semua sesi, lalu reset password |
| Ganti peran | `/admin/akun/<id>` (berlaku seketika). Minimal satu superadmin aktif dijaga sistem |

Semua aksi tercatat di `audit_log` (`/admin/audit-log`, superadmin). Aturan kata sandi: ≥ 12 karakter, bukan kata sandi umum,
tidak memuat email/nama.

## 2. Backup dan restore database

Backup manual (sebelum migrasi, impor, atau perubahan besar):
```
mysqldump --defaults-extra-file=~/.my-inapr.cnf --single-transaction --routines --no-tablespaces <DB_NAME> | gzip > inapr-$(date +%F-%H%M).sql.gz
```
`~/.my-inapr.cnf` (izin 600): `[client]` `user=…` `password=…` `host=127.0.0.1`. Password tidak diketik di baris perintah.
Backup terjadwal: `docs/DEPLOY-HOSTINGER.md` langkah 10.

Restore (uji di DB terpisah dulu):
1. Buat DB kosong uji di hPanel (mis. `…_restore_test`).
2. `gunzip -c inapr-YYYY-MM-DD.sql.gz | mysql --defaults-extra-file=~/.my-inapr.cnf <DB_RESTORE_TEST>`
3. Periksa: `SELECT COUNT(*) FROM members; SELECT MAX(created_at) FROM audit_log;`
4. Restore produksi: hentikan app (hPanel), backup kondisi sekarang dulu, restore ke DB produksi, `npm run db:migrate -- --status`
   (semua `[x]`), nyalakan app, uji asap (`/`, `/api/public/members`, login admin).
5. Catat di audit/log operasi: jam backup yang dipulihkan, data setelah jam itu hilang.

Backup berisi data pribadi (email, nomor keanggotaan lama): simpan di lokasi terbatas, hapus salinan lokal setelah dipakai.

## 3. Melihat log

- hPanel → app Node → Logs (runtime). Awalan baris:
  `[db]` galat koneksi/query (kode MySQL saja), `[lib]` galat lib (nama kelas), `[api]` API publik, `[admin-api]` login/logout,
  `[admin]` ekspor, `[mailer]` email dilewati (SMTP belum ada), `⨯ Error [PublicDataError]` = DB tidak terjangkau saat GET publik.
- Log tidak memuat email, password, token, atau badan permintaan. Bila menemukan data pribadi di log, laporkan sebagai bug.
- Jejak tindakan admin (siapa, kapan, apa, IP): `/admin/audit-log` (filter aksi/tanggal).
- Gejala umum:
  | Gejala | Kemungkinan | Tindakan |
  | --- | --- | --- |
  | `/api/public/*` 503, landing menampilkan data lokal | DB mati / `DB_*` salah | cek MySQL di hPanel, variabel, `max_user_connections` |
  | Login admin selalu 403 | `APP_ORIGIN` tidak cocok dengan domain | perbaiki `APP_ORIGIN`, restart |
  | Login admin "tidak dapat masuk" untuk semua akun | DB mati (503) atau akun terkunci/nonaktif | cek log `[admin-api]`, `admin:unlock` |
  | Formulir publik 429 untuk semua orang | rate limit memakai IP proxy | DEPLOY langkah 9 (`TRUST_PROXY_HOPS`) |
  | Perubahan admin tidak tampil di landing | cache ≤ 60 dtk / lebih dari satu proses | tunggu 1 menit; muat ulang |

## 4. Rotasi password database

Lakukan saat pengurus berganti, dugaan kebocoran, atau rutin (mis. 6 bulan).
1. hPanel → Databases → ubah password user DB app (atau buat user baru dengan hak sama — lebih aman, tanpa jeda).
2. Perbarui `DB_PASSWORD` (dan `DB_USER` bila user baru) di variabel lingkungan app hPanel dan di `~/.my-inapr.cnf` (backup cron).
3. Restart app; uji `/api/public/members` (200) dan login admin.
4. Bila memakai user baru: hapus user lama setelah app sehat.
5. Perbarui pengelola sandi organisasi; jangan kirim password lewat chat/email.
6. Catat di log operasi (tanggal, siapa). Sesi admin tidak terpengaruh.

## 5. Tugas lain

- **Migrasi skema** (rilis baru): backup → `npm run db:migrate -- --status` → `npm run db:migrate`.
- **Pendaftaran menumpuk**: `/admin/pendaftaran` (setujui/tolak; alasan penolakan wajib). Email belum terkirim otomatis (T12):
  hubungi pemohon manual.
- **Ekspor data**: `/admin/anggota` → ekspor CSV (tanpa email); `/admin/peserta/<kegiatan>` → ekspor (dengan email). Simpan berkas
  di lokasi terbatas, hapus setelah selesai. Setiap ekspor tercatat di audit log.
- **Impor anggota lama** (sekali, T14): `docs/IMPOR-ANGGOTA-LAMA.md`.
- **Pembaruan dependency**: bulanan `npm audit --omit=dev`; perbarui lewat PR, jalankan semua tes, jangan `npm audit fix --force`.

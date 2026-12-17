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
| Lupa kata sandi | Mandiri (R15, bila SMTP aktif): `/admin/login` → "Lupa kata sandi?" → tautan email (30 menit, sekali pakai; semua sesi dicabut setelah diganti). Atau superadmin: `/admin/akun/<id>` → reset (password sementara). Tanpa superadmin aktif: `npm run admin:create -- --reset-password <email>` (juga mencabut semua sesi + membuka kunci) |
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
  `[admin]` ekspor, `[mailer]` email terkirim / gagal (jenis, id antrean, kode galat) / dilewati (SMTP belum diatur) /
  `konfigurasi SMTP tidak valid` + nama variabel, `⨯ Error [PublicDataError]` = DB tidak terjangkau saat GET publik.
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
  | `/admin/antrean-email` banyak Gagal `ECONNECTION`/`ETIMEDOUT` | SMTP host/port salah atau diblokir | cek `SMTP_*`, port 465/587 dari hosting |
  | Gagal `EAUTH` | user/password SMTP salah | perbarui `SMTP_USER`/`SMTP_PASSWORD`, restart |
  | Gagal `EENVELOPE 550` / `5xx` | alamat penerima ditolak / pengirim tidak diizinkan | cek alamat anggota; `MAIL_FROM` harus domain ber-SPF/DKIM |
  | Email masuk spam | SPF/DKIM/DMARC belum benar | LAUNCH-CHECKLIST bagian D (email) |
  | Unggah bukti selalu "tidak tersedia" (503) | `UPLOAD_DIR` kosong/salah (log `[uploads] konfigurasi tidak valid`), kuota temp penuh, atau DB mati | perbaiki `UPLOAD_DIR` (absolut, di luar folder app), jalankan `npm run uploads:purge`, restart |
  | Unggah selalu "terlalu besar" walau < 2 MB | batas badan di proxy hosting | naikkan batas proxy untuk `/api/public/uploads` (≥ 2,1 MB) |
  | "Lihat bukti" 404 | unggahan belum tertaut / berkas hilang dari `UPLOAD_DIR` / isi berkas berubah (SHA-256) | cek folder & backup; jangan menyunting berkas di `UPLOAD_DIR` |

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
- **Pendaftaran menumpuk**: `/admin/pendaftaran` (setujui/tolak; alasan penolakan wajib). Bila SMTP aktif, pemohon menerima email
  (Member ID / alasan) otomatis; bila tidak, hubungi pemohon manual.
- **Antrean email** (R15, superadmin): `/admin/antrean-email?status=failed`. Perbaiki penyebab (tabel gejala di atas), lalu
  **Kirim ulang** per baris (konfirmasi dua tahap, tercatat `email.resend`) atau tunggu cron `npm run mail:flush` (maks. 10
  percobaan otomatis; setelah itu hanya Kirim ulang manual). Isi email tidak ditampilkan; email terkirim terhapus setelah 30 hari.
- **Bukti bayar (R16)**: buka di `/admin/pendaftaran/<id>` → "Lihat bukti" (gambar) atau "Unduh" (PDF; buka dengan penampil
  lokal). Jangan meneruskan berkas lewat chat/email publik. Setiap akses tercatat di audit log (`upload.view`/`upload.download`).
  Berkas mencurigakan: jangan buka; tolak pendaftaran dan minta bukti baru. Tidak ada pemindaian antivirus.
- **Pembersihan unggahan**: cron `npm run uploads:purge` (tiap jam). Manual dengan retensi: `npm run uploads:purge -- --retensi-hari 365`.
  Permintaan hapus data pemohon: hapus anggota/pendaftarannya → baris berkas ikut terhapus, berkasnya disapu purge berikutnya.
- **Pulihkan backup**: dump DB DAN arsip `UPLOAD_DIR` dari tanggal yang sama (DEPLOY 10b).
- **Uji kirim email setelah mengubah `SMTP_*`**: setujui/tolak pendaftaran uji milik pengurus sendiri, atau minta tautan
  "Lupa kata sandi?" untuk akun admin sendiri; pastikan email tiba (bukan di spam) dan status Terkirim.
- **Ekspor data**: `/admin/anggota` → ekspor CSV (tanpa email); `/admin/peserta/<kegiatan>` → ekspor (dengan email). Simpan berkas
  di lokasi terbatas, hapus setelah selesai. Setiap ekspor tercatat di audit log.
- **Impor anggota lama** (sekali, T14): `docs/IMPOR-ANGGOTA-LAMA.md`.
- **Pembaruan dependency**: bulanan `npm audit --omit=dev`; perbarui lewat PR, jalankan semua tes, jangan `npm audit fix --force`.

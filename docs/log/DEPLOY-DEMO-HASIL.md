# Hasil deploy demo ke Vercel

Tanggal: 2026-12-18. Dikerjakan lewat Vercel CLI 69.5.0 dari folder lokal `web` (tanpa commit/push).

## URL demo
- Produksi: https://inapr-demo.vercel.app (proyek Vercel `inapr-demo`, region fungsi default)
- Admin: https://inapr-demo.vercel.app/admin/masuk (email `admin@inapr.example`; sandi acak diberikan sekali di chat, tidak ditulis di berkas)

## Infrastruktur
- Database: MySQL 8.4 Aiven (utf8mb4), TLS dengan verifikasi penuh memakai CA Aiven lewat `DATABASE_SSL_CA`.
  Migrasi 0000 sampai 0004 (termasuk `batas_laju`) diterapkan; seed dijalankan dengan `ALLOW_REMOTE_SEED=ya`
  (pengaturan, superadmin, data contoh). 19 tabel.
- Berkas: Vercel Blob store `inapr-demo-berkas`, akses private, terhubung ke Production.
- Cron: `/api/cron/pengingat` harian 01.00 UTC (`vercel.json`).
- Email: `EMAIL_DRIVER=console` (email hanya tampil di Vercel > Logs).

## Env var di Vercel (Production; nama saja)
SITE_URL, SESSION_SECRET, CRON_SECRET, DATABASE_URL, DATABASE_SSL, DATABASE_SSL_CA, STORAGE_DRIVER, EMAIL_DRIVER,
BLOB_READ_WRITE_TOKEN (diisi otomatis saat Blob dihubungkan). Semua bertipe Sensitive, tidak bisa dibaca ulang
dari dashboard atau `vercel env pull`. Tidak diisi di Vercel: ALLOW_REMOTE_SEED, ADMIN_AWAL_*, variabel tes.

## Uji asap (curl dan Playwright pada URL produksi)
Lulus: `/`, `/daftar`, `/masuk`, `/admin/masuk`, `/kegiatan`, `/berita`, `/publikasi`, `/anggota`, `/tentang`,
`/kontak`, `/privasi`, `/sertifikat`, `/sitemap.xml` = 200; `/akun` tanpa sesi = 307 ke `/masuk`; halaman acara
`/kegiatan/judul-webinar-akan-datang` = 200; kalender ICS acara = 200 `text/calendar`; header CSP dan HSTS ada;
cron tanpa token = 401; cron dengan Bearer = 200 (ringkasan JSON); login admin sungguhan berhasil (cookie
`inapr_admin` httpOnly, secure, Lax) dan `/admin`, `/admin/pendaftaran`, `/admin/anggota`, `/admin/pengaturan` = 200;
Blob private: tulis, baca, hapus berkas uji berhasil.
Catatan: `/direktori` = 404 karena rute itu memang tidak ada (rute direktori adalah `/anggota`).

## Masih manual
1. Ganti kata sandi admin awal setelah masuk pertama.
2. Alur penuh dengan unggah foto dan bukti bayar lewat `/daftar` belum diuji (akan menulis data ke DB demo).
3. Email hanya masuk Logs (console); kode masuk anggota dibaca dari Logs. Ganti ke SMTP bila perlu email sungguhan.
4. `DATABASE_SSL_CA` diambil dari rantai TLS server (pinning sekali). Untuk jangka panjang, unduh CA dari konsol
   Aiven dan perbarui env. Aiven tidak membatasi IP secara bawaan, tetapi periksa daftar IP yang diizinkan.
5. Koneksi otomatis ke GitHub (`eisaidubilu/Website-INAPR`) gagal saat `vercel link`; deploy hanya lewat CLI.
   Sambungkan repo di dashboard bila ingin deploy otomatis.
6. Data contoh dari seed ada di DB; hapus lewat admin atau seed ulang dengan `-- --tanpa-contoh` di DB baru.
7. Placeholder di Pengaturan (`[NAMA BANK]`, `[EMAIL RESMI]`) dan tinjauan di ponsel/tablet.
8. `vercel link` menambah `VERCEL_OIDC_TOKEN` ke `.env.local` (di-ignore git); hapus bila tidak dipakai.

# Deploy demo ke Vercel

Panduan menjalankan situs INAPR (Next.js 16 + MySQL) sebagai demo di **Vercel** (fungsi serverless, tanpa disk
permanen) dengan **database MySQL online** dan **Vercel Blob** untuk berkas unggahan. Rincian keputusannya ada di
`docs/log/KEPUTUSAN.md` (tugas 12) dan hasil audit di `docs/log/AUDIT-DEPLOY.md`.

Aplikasi tetap bisa dijalankan di server Node biasa (`npm run build && npm run start`, `STORAGE_DRIVER=lokal`,
`UPLOAD_DIR` absolut di disk permanen); bagian 10 merangkum bedanya.

## 1. Gambaran

| Bagian | Di Vercel | Catatan |
| --- | --- | --- |
| Aplikasi | fungsi serverless Node (banyak instance pendek) | `next build` biasa; layanan dan install command di `vercel.json` |
| Database | MySQL 8 online dengan TLS | koneksi per instance dibatasi `DB_POOL_MAX` (bawaan 3) |
| Berkas unggahan | Vercel Blob, store **private** | berkas selalu dialirkan lewat route aplikasi; URL blob tidak pernah dikirim ke browser |
| Pembatas laju | tabel `batas_laju` di database | dibagi semua instance; baris kedaluwarsa dibersihkan di jalur yang sama |
| Pengingat masa berlaku | Vercel Cron harian (`vercel.json`) | `GET /api/cron/pengingat` + `Authorization: Bearer CRON_SECRET` |
| PDF kartu/surat/sertifikat | dibuat di fungsi; font `src/assets/fonts` ikut bundel | `maxDuration` 30 detik |
| Migrasi dan seed | dijalankan dari laptop, **tidak** saat build | bagian 5 |

## 2. Environment variable

Isi di Vercel: Project > Settings > Environment Variables. Centang **Production** (dan **Preview** hanya bila memang
memakai deployment preview, lihat bagian 9). Semua divalidasi saat server mulai (`src/instrumentation.ts` +
`src/lib/env-produksi.ts`): bila ada yang kurang, fungsi gagal mulai dan log menyebut **nama** variabelnya (nilai
tidak pernah dicetak). Daftar lengkap dengan penjelasan: `.env.example`.

| Variabel | Wajib | Contoh (bukan nilai asli) | Keterangan |
| --- | --- | --- | --- |
| `SITE_URL` | ya | `https://inapr-demo.vercel.app` | asal situs tanpa path, `https://`. Dipakai di semua tautan email, tautan masuk, QR sertifikat, metadata |
| `SESSION_SECRET` | ya | (acak, >= 32 karakter) | mengganti nilainya mengeluarkan semua sesi |
| `DATABASE_URL` | ya | `mysql://inapr_app:<sandi>@db.contoh.cloud:4000/inapr_demo` | karakter khusus di sandi di-encode URL |
| `DATABASE_SSL` | ya untuk DB online | `true` | TLS dengan verifikasi sertifikat (CA bawaan Node). `false` hanya untuk DB lokal |
| `DATABASE_SSL_CA` | tidak | `-----BEGIN CERTIFICATE-----...` | CA penyedia (PEM) bila memakai CA sendiri yang tidak ada di daftar CA Node (mis. Aiven "Project CA"; tanpanya galat `self-signed certificate in certificate chain`). Verifikasi tetap penuh. Juga dibaca `db:migrate` dan `db:seed` |
| `DB_POOL_MAX` | tidak | `3` | koneksi per instance (1-50, bawaan 3). Total koneksi kira-kira jumlah instance x nilai ini |
| `CRON_SECRET` | ya | (acak, >= 16 karakter) | Vercel Cron mengirimnya otomatis sebagai Bearer |
| `STORAGE_DRIVER` | ya | `blob` | di Vercel wajib `blob` (validasi menolak `lokal` saat `VERCEL=1`). Juga dibaca saat **build** (batas body server action) |
| `BLOB_READ_WRITE_TOKEN` | ya bila `blob` | `vercel_blob_rw_...` | diisi otomatis saat Blob store dihubungkan ke project (bagian 4) |
| `UPLOAD_MAKS_MB` | tidak | `4` | batas keras per berkas; dengan `blob` tidak bisa lebih dari 4 (batas body Vercel 4,5 MB) |
| `EMAIL_DRIVER` | ya | `smtp` | `console` = email hanya dicetak ke log fungsi (Vercel > Logs) |
| `SMTP_HOST`, `SMTP_PORT` | bila `smtp` | `smtp.contoh.cloud`, `587` | 465 = TLS langsung, 587 = STARTTLS |
| `SMTP_USER`, `SMTP_PASS` | bila server SMTP minta login | | `SMTP_PASS` wajib bila `SMTP_USER` diisi |
| `EMAIL_FROM` | bila `smtp` | `INAPR <noreply@domain-anda>` | domainnya harus diizinkan server SMTP (SPF/DKIM) |
| `UPLOAD_DIR` | tidak | | hanya untuk `STORAGE_DRIVER=lokal`; abaikan di Vercel |
| `ALLOW_REMOTE_SEED` | **jangan diisi di Vercel** | `ya` | hanya di terminal laptop saat seed database online |
| `ADMIN_AWAL_EMAIL`, `ADMIN_AWAL_PASSWORD`, `ADMIN_AWAL_NAMA` | **jangan diisi di Vercel** | | hanya di terminal saat seed pertama |
| `DATABASE_URL_TEST`, `E2E_DATABASE_URL` | **jangan diisi di Vercel** | | khusus tes |

Membuat nilai acak: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`.
`NODE_ENV`, `VERCEL`, dan `VERCEL_PROJECT_PRODUCTION_URL` diisi Vercel sendiri. Bila `SITE_URL` terlupa saat build,
metadata memakai domain produksi Vercel, tetapi server tetap menolak mulai sampai `SITE_URL` diisi.

## 3. Pengaturan project Vercel

1. Import repo di Vercel. **Root Directory**: folder yang berisi `package.json` aplikasi ini (akar repo `web`).
2. **Framework Preset**: Next.js. **Install Command** diatur `vercel.json`: `npm ci --include=dev` (Tailwind,
   TypeScript, dan alat build lain ada di devDependencies; tanpa `--include=dev` install di Vercel melewatinya).
   **Build Command**: `npm run build` (= `next build`; tidak menjalankan migrasi dan tidak butuh variabel database).
   **Output Directory**: bawaan (kosongkan).
3. **Node.js Version**: 22.x (Settings > Build and Deployment). `package.json` `engines` = `>=22.18`; Next 16 butuh
   minimal 20.9.
4. Isi environment variable (bagian 2), hubungkan Blob store (bagian 4), lalu **Redeploy** supaya build membaca
   `STORAGE_DRIVER=blob` (menurunkan batas body server action ke 4,5 MB).
5. Durasi fungsi: route PDF dan halaman yang aksinya membuat PDF memakai `maxDuration = 30`, cron `60`. Semuanya di
   bawah batas paket gratis; tidak perlu diubah di dashboard.
6. `vercel.json` berisi layanan `app` (akar `.`, framework nextjs, install command di atas), rewrite semua path ke
   layanan itu, dan jadwal cron (bagian 6). Jangan menghapus bagian `services`/`rewrites` saat mengubah cron.

## 4. Membuat Blob store

1. Dashboard Vercel > **Storage** > **Create** > **Blob**. Pilih akses **Private** (berkas tidak bisa dibuka tanpa
   token). Beri nama, mis. `inapr-demo-berkas`.
2. **Connect Project** > pilih project ini, centang environment Production (dan Preview bila dipakai). Vercel menambah
   `BLOB_READ_WRITE_TOKEN` ke environment project.
3. Isi `STORAGE_DRIVER=blob`, lalu redeploy.

Cara kerja: foto anggota, bukti bayar, tanda tangan, dan gambar/PDF konten disimpan dengan kunci acak
(`foto/<32 hex>.jpg`, `publik/kegiatan/<32 hex>.png`, ...) tanpa akhiran acak tambahan dan tanpa menimpa. Route
aplikasi (`/admin/berkas/...` dengan pemeriksaan admin, `/akun/foto` untuk pemiliknya, `/media/publik/...` untuk
konten publik) mengambil berkas dari Blob di sisi server lalu mengalirkannya. Token salah atau store tidak ada:
pengguna melihat pesan ramah ("gangguan di server"), log fungsi menyebut sebabnya tanpa token.

Berkas yang dulu diunggah ke `./storage` di laptop **tidak** ikut pindah. Pakai database demo baru (bagian 5) supaya
tidak ada baris yang menunjuk berkas lokal.

## 5. Migrasi dan seed ke database online dari laptop

Database: MySQL 8 (atau layanan yang kompatibel MySQL dan mendukung foreign key) dengan TLS. Buat satu database kosong
(`utf8mb4`) dan satu user dengan hak penuh atas database itu saja. Izinkan koneksi dari internet (fungsi Vercel tidak
punya IP tetap).

Jalankan dari folder `web/` di laptop. Variabel di baris perintah menang atas `.env.local`:

```bash
# 1. Migrasi (aman diulang; hanya migrasi yang belum tercatat yang diterapkan)
DATABASE_URL="mysql://inapr_app:<sandi>@db.contoh.cloud:4000/inapr_demo" DATABASE_SSL=true npm run db:migrate
#    -> mencetak "[drizzle] database tujuan: db.contoh.cloud:4000/inapr_demo (SSL) (BUKAN lokal)"

# 2. Seed: pengaturan bawaan + superadmin awal (+ data contoh board desain, kecuali --tanpa-contoh)
DATABASE_URL="mysql://..." DATABASE_SSL=true ALLOW_REMOTE_SEED=ya \
ADMIN_AWAL_EMAIL="admin@domain-anda" ADMIN_AWAL_PASSWORD="<min 12 karakter>" ADMIN_AWAL_NAMA="Admin Demo" \
npm run db:seed
```

- `db:seed` selalu mencetak `Database tujuan: host:port/db` dan **menolak** host selain `localhost`/`127.0.0.1`/`::1`
  kecuali `ALLOW_REMOTE_SEED=ya`. Periksa baris itu sebelum menekan Enter.
- Seed aman diulang: pengaturan yang sudah diubah admin dan kata sandi admin yang sudah ada tidak ditimpa, data contoh
  tidak digandakan. Tambahkan `-- --tanpa-contoh` bila demo tidak boleh berisi data contoh.
- Setiap kali ada berkas baru di `drizzle/`, jalankan langkah 1 **sebelum** deploy kode yang membutuhkannya.
- Di PowerShell: `$env:DATABASE_URL="..."; $env:DATABASE_SSL="true"; npm run db:migrate`, lalu hapus variabelnya
  (`Remove-Item Env:DATABASE_URL`).

## 6. Cron pengingat masa berlaku

Bagian `crons` di `vercel.json`:

```json
"crons": [{ "path": "/api/cron/pengingat", "schedule": "0 1 * * *" }]
```

- `0 1 * * *` = 01.00 UTC = **08.00 WIB**. Vercel Cron memanggil `GET` URL produksi dan, karena `CRON_SECRET`
  terisi, menambahkan `Authorization: Bearer <CRON_SECRET>`. Route menerima `GET` dan `POST` dengan pemeriksaan yang
  sama (perbandingan waktu-konstan): tanpa token atau token salah `401`, `CRON_SECRET` kosong `503`.
- **Paket gratis (Hobby)**: cron hanya boleh harian, dan waktunya bisa meleset dalam jam yang dijadwalkan (antara
  08.00 dan 08.59 WIB). Cron hanya berjalan di deployment **produksi**, tidak di preview.
- Logika pengingat tidak bergantung jam tepat: H-30 (angka dari Pengaturan) dan H-7 memakai jendela, jadi cron yang
  terlewat sehari tetap mengejar. Setiap pengingat dicatat di `pengingat_terkirim` sebelum email dikirim, sehingga
  panggilan ganda tidak mengirim dua kali. Maksimal 200 email per panggilan (`tersisa` > 0 = sisanya besok).
- Penjadwal lain (GitHub Actions, cron-job.org) boleh memanggil `POST` dengan header yang sama.

Uji manual:

```bash
curl -i https://<domain>/api/cron/pengingat                                    # 401
curl -s -H "Authorization: Bearer $CRON_SECRET" https://<domain>/api/cron/pengingat  # 200 + ringkasan JSON
```

Riwayat panggilan: Vercel > Project > Settings > Cron Jobs (tombol **Run** untuk memicu manual) dan Logs.

## 7. Batas unggahan

Fungsi Vercel menolak body permintaan di atas 4,5 MB. Karena itu, saat `STORAGE_DRIVER=blob`:

- Batas per berkas = `UPLOAD_MAKS_MB` (bawaan **4 MB**, tidak bisa lebih). Pengaturan admin "Batas ukuran berkas"
  dibatasi ke nilai ini; teks bantuan formulir dan pesan galat mengambil angkanya dari konstanta, bukan teks tetap.
- Pendaftaran mengirim foto dan bukti bayar dalam satu permintaan, jadi jumlah keduanya dibatasi **4,3 MB** (diperiksa
  di browser dan di server, pesan menyebut ukuran bukti maksimal yang masih muat).
- Foto dikompres di browser seperti sebelumnya. **PDF tidak bisa dikompres**: PDF di atas batas ditolak dengan pesan
  jelas (unggah tangkapan layar JPG atau PDF yang lebih kecil).

## 8. Daftar periksa sebelum demo

- [ ] Di laptop, pada commit yang di-deploy: `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e`,
      `npm run build` lulus.
- [ ] Database online dibuat; `npm run db:migrate` (bagian 5) sukses dan mencetak host yang benar; seed admin sudah.
- [ ] Blob store **private** dibuat dan terhubung; `STORAGE_DRIVER=blob`.
- [ ] Semua variabel wajib bagian 2 terisi untuk Production; `ALLOW_REMOTE_SEED`, `ADMIN_AWAL_*`, variabel tes TIDAK
      ada di Vercel. Redeploy setelah mengubah env.
- [ ] Deployment terbaru **Ready** dan Logs tidak menampilkan "Konfigurasi environment produksi belum lengkap".
- [ ] `curl -I https://<domain>/` = 200 dengan `Content-Security-Policy` dan `Strict-Transport-Security`;
      `/akun` tanpa sesi = 307 ke `/masuk`; cron tanpa token = 401.
- [ ] Masuk `/admin/masuk`, ganti kata sandi admin awal.
- [ ] Alur demo sekali di domain Vercel: daftar anggota (foto + bukti) -> admin membuka bukti dan menyetujui -> email
      sambutan (lampiran kartu + surat) -> anggota masuk dengan kode -> unduh kartu PDF -> daftar webinar -> admin
      menandai hadir -> klaim sertifikat -> buka `/sertifikat/<kode>`.
- [ ] Unggah gambar kegiatan dan sampul berita dari admin; tampil di halaman publik.
- [ ] Pengaturan (`/admin/pengaturan`): biaya, rekening, durasi, batas unggah (maks 4 MB) benar; placeholder
      `[NAMA BANK]`, `[EMAIL RESMI]` diganti atau disepakati tetap.
- [ ] Settings > Cron Jobs menampilkan `/api/cron/pengingat`; **Run** sekali, jawaban 200.
- [ ] Email: satu pendaftaran uji ke alamat sungguhan masuk (cek spam).
- [ ] Buka situs di ponsel (lebar 390) dan tablet.

## 9. Batasan yang diketahui

1. **Ukuran berkas**: maks 4 MB per berkas dan 4,3 MB foto + bukti sekaligus. PDF besar ditolak.
2. **Cron paket gratis**: sekali sehari, jam bisa meleset sampai 59 menit, hanya di produksi.
3. **Pembatas laju** di database bersifat perkiraan: hitung lalu sisip tidak atomik, dua permintaan yang tepat
   bersamaan bisa sama-sama lolos. Bila database galat, percobaan diizinkan (gagal-terbuka) dan dicatat di log.
   Penguncian akun admin (`percobaan_masuk`) dan batas salah kode anggota tetap atomik.
4. **Koneksi database**: setiap instance membuka sampai `DB_POOL_MAX` koneksi. Lonjakan pengunjung = banyak instance;
   sesuaikan dengan batas koneksi paket database (mis. 3 x 20 instance = 60 koneksi).
5. **URL blob** tidak bisa ditebak dan store private (butuh token), tetapi URL bukan rahasia; aplikasi tidak pernah
   mengirimkannya ke browser. Siapa pun yang memegang `BLOB_READ_WRITE_TOKEN` bisa membaca semua berkas.
6. **Deployment preview** memakai database dan Blob store yang sama bila env-nya dicentang untuk Preview. Untuk demo,
   centang env hanya untuk Production atau matikan preview, supaya cabang uji tidak menulis ke data demo.
7. **Cold start**: permintaan pertama setelah sepi lebih lambat (membuka koneksi database, memuat font PDF).
8. **Berkas lokal lama** tidak dipindah ke Blob; tidak ada alat migrasi berkas.
9. **`EMAIL_DRIVER=console`** di Vercel: email hanya tampil di Logs, kode masuk anggota harus dibaca dari sana.
10. **Cadangan**: Blob dan database online tidak dicadangkan oleh aplikasi; pakai fitur cadangan penyedia database.

## 10. Bila tidak memakai Vercel (server Node biasa)

`STORAGE_DRIVER=lokal` (bawaan) dan `UPLOAD_DIR` absolut di disk permanen di luar folder deploy dan di luar folder
yang disajikan web server. Batas berkas kembali 5 MB, body server action 11 MB (reverse proxy minimal 12 MB, mis.
Nginx `client_max_body_size 12m;`). Jalankan `npm ci && npm run build && npm run db:migrate && npm run start`
di bawah pengelola proses; cron pengingat dari crontab:
`0 1 * * * curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://<domain>/api/cron/pengingat > /dev/null`.
Proxy harus MENIMPA `X-Forwarded-For` (IP klien untuk pembatas laju). Validasi env produksi tetap berlaku (tanpa
syarat khusus Vercel).

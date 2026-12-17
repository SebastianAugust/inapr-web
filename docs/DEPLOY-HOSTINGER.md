# Deploy ke Hostinger — DRAF

> **BELUM DIVERIFIKASI — plan Hostinger belum dikonfirmasi (T1).** Semua langkah di bawah adalah rencana berdasarkan
> fitur "Node.js Web App" Hostinger (plan Business / Cloud) dan belum pernah dicoba pada akun INAPR. Nama menu hPanel,
> versi Node yang tersedia, batas sumber daya, dan perilaku proxy WAJIB dicek ulang saat deploy pertama (T11).
> Tandai tiap langkah yang sudah dibuktikan di bagian "Log verifikasi" di akhir.

## 0. Ringkasan arsitektur produksi

- Satu app Node (`next start`) melayani: landing statis (`public/landing`, hasil `npm run build:landing`), `/api/public/*`,
  `/admin`, `/api/admin/*`. Satu domain, tanpa CORS.
- Database MySQL/MariaDB di hosting yang sama (hPanel), diakses lewat `127.0.0.1`.
- Email lewat SMTP (R15, `nodemailer`) bila `SMTP_HOST` diatur; tanpa itu email dilewati (NOOP).
- Unggah bukti bayar (R16) ke `UPLOAD_DIR` (folder persisten DI LUAR folder deploy); tanpa `UPLOAD_DIR` unggah nonaktif
  (formulir tetap jalan dengan tautan / tanpa bukti).

## 1. Prasyarat

- Plan yang mendukung Node.js Web App (Business atau Cloud) — **T1**.
- Repo GitHub tim (`Website-INAPR`). Hostinger menghubungkan **satu akun GitHub per plan**: pakai akun organisasi/pengurus INAPR
  (BR-19: aset atas nama INAPR, minimal 2 orang punya akses), bukan akun pribadi pengembang.
- Branch yang di-deploy: tentukan (mis. `main`), hanya berisi kode yang sudah lulus `npm run build`, `npm run lint`, `npm test`
  dan `npm run e2e` dengan MySQL.

## 2. Versi Node

Hostinger menawarkan 18 / 20 / 22 / 24. Pilih **22 (≥ 22.18) atau 24**.
- 18: tidak bisa (Next 16 butuh ≥ 20.9).
- 20: `next build`/`next start` jalan, tetapi skrip `npm run admin:create`, `admin:unlock`, `npm test` mengimpor berkas `.ts`
  langsung (type stripping Node, bawaan sejak 22.18) dan **gagal di Node 20**. `package.json` mencantumkan `engines.node >=22.18.0`.
- Landing butuh `^20.19 || >=22.12` (terpenuhi oleh 22/24).

## 3. Pengaturan app di hPanel

| Isian | Nilai |
| --- | --- |
| Sumber | GitHub → repo `Website-INAPR`, branch rilis |
| Direktori root | akar repo (yang berisi `package.json` app Next) |
| Install | `npm ci --include=dev` (lihat catatan) |
| Build command | `npm run build` (= `build:landing` + `next build`) |
| Start command | `npm start` (= `next start`; port dari `PORT` yang diberikan Hostinger) |
| Node | 22 atau 24 |

Catatan build:
- Build di hosting butuh devDependencies, baik di app Next maupun di `landing/` (TypeScript, Tailwind, Vite,
  `@vitejs/plugin-react`). Bila `NODE_ENV=production` aktif saat install, npm **melewati devDependencies**. Karena itu
  install app memakai `npm ci --include=dev`. `next start` sudah memakai mode produksi sendiri, jadi jangan set
  `NODE_ENV=production` sebagai variabel build kecuali memang diwajibkan platform.
- `npm run build` (`scripts/copy-landing.mjs`) menjalankan `npm ci --include=dev` di `landing/` bila salah satu paket build
  (`vite`, `typescript`, `@vitejs/plugin-react`, `@tailwindcss/vite`) belum terpasang, lalu Vite + prerender. Dengan
  begitu build landing tetap jalan walau `NODE_ENV=production`, atau walau ada `landing/node_modules` sisa install produksi
  atau cache (R15; sebelumnya gagal `Cannot find module 'vite'` di Vercel).
- `public/landing` tidak di-commit (`.gitignore`), jadi build landing harus terjadi di server (atau di CI lalu artefak diunggah).
- Build memakan memori (Next + Vite). Bila build di hPanel kehabisan memori: build di CI/lokal dan unggah hasil (perlu dicek
  apakah Hostinger mendukung deploy artefak).

## 4. Variabel lingkungan (nama saja; nilai di hPanel, JANGAN di repo)

| Nama | Wajib | Keterangan |
| --- | --- | --- |
| `DB_HOST` | ya | `127.0.0.1` (bukan `localhost`: Node 17+ bisa mencoba `::1` lebih dulu) |
| `DB_PORT` | ya | biasanya `3306` |
| `DB_USER` | ya | user DB khusus app (bukan user utama hPanel) |
| `DB_PASSWORD` | ya | rahasia |
| `DB_NAME` | ya | nama DB dari hPanel (biasanya berawalan `u123456789_`) |
| `APP_ORIGIN` | ya | `https://inapr.org,https://www.inapr.org` — pemeriksaan asal (CSRF) API publik & admin |
| `TRUST_PROXY_HOPS` | tidak | default `1`; lihat langkah 9 |
| `CLIENT_IP_HEADER` | tidak | kosong, kecuali terbukti proxy MENIMPA `X-Real-IP` |
| `VITE_SITE_URL` | saat rilis | URL kanonik landing (dibaca saat **build**; mengubahnya = build ulang). Kosong selama draf |
| `VITE_SLIDES_BASE_URL` | opsional | lokasi PDF slide (T7; dibaca saat build) |

Email SMTP (R15) — **DRAF, belum diverifikasi dengan SMTP nyata.** Nama saja; isi di hPanel:

| Nama | Wajib | Keterangan |
| --- | --- | --- |
| `SMTP_HOST` | untuk email | host SMTP (mis. dari email hosting Hostinger atau penyedia transaksional). Kosong = email NOOP |
| `SMTP_PORT` | tidak | bawaan `465` bila `SMTP_SECURE=true`, selain itu `587` |
| `SMTP_SECURE` | tidak | `true` = TLS langsung (465); `false` = STARTTLS (587; diwajibkan untuk host non-lokal) |
| `SMTP_USER` / `SMTP_PASSWORD` | biasanya | berpasangan; rahasia |
| `MAIL_FROM` | bila `SMTP_HOST` | mis. `INAPR <noreply@inapr.org>`; domain wajib punya SPF + DKIM (lihat LAUNCH-CHECKLIST) |
| `MAIL_REPLY_TO` | tidak | alamat balasan (mis. sekretariat) |

Konfigurasi tidak valid (mis. `MAIL_FROM` kosong) dicatat sekali di log sebagai `[mailer] konfigurasi SMTP tidak valid`
+ NAMA variabel (nilai tidak dicetak) dan email dianggap tidak aktif. `APP_ORIGIN` juga dipakai untuk tautan reset kata
sandi (origin pertama); tanpa `APP_ORIGIN` fitur lupa kata sandi nonaktif.

Unggah bukti bayar (R16) — **DRAF, belum diverifikasi di Hostinger.** Nama saja:

| Nama | Wajib | Keterangan |
| --- | --- | --- |
| `UPLOAD_DIR` | untuk unggah | path ABSOLUT, mis. `/home/<user>/inapr-uploads`. HARUS persisten dan DI LUAR folder deploy app (redeploy/`git pull` bisa mengosongkan folder app) serta di luar `public/`. Dibuat otomatis (izin 0700) bila belum ada. Kosong = unggah nonaktif (503) |
| `UPLOAD_MAX_TEMP_FILES` / `UPLOAD_MAX_TEMP_MB` | tidak | kuota unggahan belum tertaut (bawaan 200 / 100 MB) |
| `UPLOAD_RETENTION_DAYS` | tidak | kosong = simpan selama pendaftaran ada; N = hapus berkas pendaftaran yang sudah diputuskan > N hari |

App menolak `UPLOAD_DIR` yang relatif, di dalam folder app, atau memuat folder app (log `[uploads] konfigurasi tidak valid`,
unggah nonaktif). Pastikan proses Node bisa menulis ke sana dan web server (LiteSpeed/Apache) TIDAK menyajikannya
(jangan di bawah `public_html`). Batas badan permintaan di proxy hosting harus ≥ 2,1 MB untuk `/api/public/uploads`
(cek; LiteSpeed/Apache bisa punya batas sendiri → 413 dari proxy, ditampilkan landing sebagai "berkas terlalu besar").

Tidak dipakai di produksi: `API_BASE`, `E2E_*`, `PERF_N`, `BROWSER_PATH`, `EXPECT_HSTS` (hanya skrip tes).

## 5. Database MySQL di hPanel

1. hPanel → Databases → MySQL: buat database + user + password kuat; beri user hak hanya ke DB itu.
2. Catat nama DB/user lengkap (berawalan). Host untuk app di server yang sama: `127.0.0.1`.
3. Jangan aktifkan "Remote MySQL" kecuali perlu; bila sementara diaktifkan, batasi ke satu IP dan matikan lagi.
4. Charset: skema membuat tabel `utf8mb4` / `utf8mb4_unicode_ci` sendiri.

## 6. Migrasi di produksi

Lewat SSH (plan Business/Cloud, **cek ketersediaan SSH**) di folder app, dengan variabel `DB_*` yang sama:
```
npm run db:migrate -- --status     # lihat yang belum
npm run db:migrate                 # jalankan; tercatat di schema_migrations, aman diulang
```
- **Backup dulu** (langkah 10) sebelum migrasi pada DB berisi data.
- JANGAN `npm run db:seed:dev` (ditolak bila `NODE_ENV=production` atau host bukan lokal, tetapi jangan diandalkan).
- Bila skrip butuh `.env.local` di server: buat berkas itu lewat SSH/File Manager dengan izin baca pemilik saja, jangan di-commit.

## 7. Admin pertama

```
npm run admin:create      # prompt: email, nama, peran (superadmin untuk akun pertama), kata sandi 2x (tersembunyi)
```
- Butuh terminal interaktif (SSH). Kata sandi ≥ 12 karakter, tidak umum; tidak pernah lewat argumen.
- Buat minimal **dua** superadmin milik dua pengurus berbeda (BR-19); akun untuk pengurus lain dibuat dari panel `/admin/akun`
  (password sementara sekali tampil).
- Tanpa SSH: jalankan `npm run admin:create` di laptop pengurus dengan `DB_*` mengarah ke host Remote MySQL Hostinger
  (aktifkan sementara untuk satu IP, langkah 5.3), lalu matikan lagi Remote MySQL dan hapus kredensial dari laptop.

## 8. Domain dan SSL

1. Arahkan domain `inapr.org` (dan `www`) ke app Node di hPanel; pilih satu kanonik, alihkan yang lain (301).
2. Aktifkan SSL (Let's Encrypt bawaan hPanel) dan "force HTTPS".
3. Cookie admin `__Host-inapr_admin` hanya bekerja lewat HTTPS — login admin di HTTP akan gagal (wajar).
4. HSTS dikirim app di produksi: `max-age=604800` (1 minggu), tanpa `includeSubDomains` dan tanpa `preload` (R14). Naikkan
   bertahap setelah HTTPS stabil di semua subdomain (1 minggu → 1 bulan → 6 bulan) dengan mengubah `next.config.ts`
   (lihat `docs/AUDIT-KEAMANAN.md` S-03 dan `docs/LAUNCH-CHECKLIST.md`).
5. Uji: `curl -I https://inapr.org/` → 200, header keamanan ada, tanpa `X-Powered-By`; `npm run test:security` dengan
   `API_BASE=https://inapr.org` HANYA di staging (skrip mengirim muatan uji dan memicu rate limit).

## 9. Verifikasi proxy / IP klien (wajib sekali)

1. `curl -s -X POST https://<domain>/api/public/registrations -H 'Origin: https://<domain>' -H 'Content-Type: application/json' -H 'X-Forwarded-For: 1.2.3.4' --data '{}'` × 6.
2. Bila permintaan ke-6 → 429, lalu dari IP lain (HP) masih 400: proxy menambahkan IP asli → `TRUST_PROXY_HOPS=1` benar.
3. Bila ganti nilai XFF palsu tiap permintaan selalu lolos (tidak pernah 429): proxy meneruskan XFF klien → limiter bisa
   dilewati; coba `CLIENT_IP_HEADER=x-real-ip` atau `TRUST_PROXY_HOPS=2`, ulangi. Catat hasilnya di sini.

## 10. Backup database terjadwal

- Hostinger membuat backup otomatis (frekuensi tergantung plan — cek). Jangan jadikan satu-satunya backup.
- Cron hPanel (harian, mis. 02:00 WIB), contoh perintah (password dari berkas opsi, bukan argumen):
  ```
  mysqldump --defaults-extra-file=$HOME/.my-inapr.cnf --single-transaction --routines --no-tablespaces <DB_NAME> | gzip > $HOME/backup/inapr-$(date +\%F).sql.gz
  find $HOME/backup -name 'inapr-*.sql.gz' -mtime +30 -delete
  ```
  `~/.my-inapr.cnf` berisi `[client] user=… password=… host=127.0.0.1`, izin `600`.
- Salin backup mingguan ke luar Hostinger (Google Drive organisasi INAPR). Backup berisi data pribadi: simpan terbatas.
- Uji pemulihan minimal sekali sebelum rilis (lihat `docs/RUNBOOK.md`).

## 10a. Cron antrean email (R15) — DRAF

Email notifikasi (anggota disetujui/ditolak) dikirim seketika setelah aksi admin; yang gagal (SMTP sibuk/mati) tetap di
tabel `email_outbox` dan dikirim ulang oleh:

```
cd ~/<folder-app> && npm run mail:flush
```

- Jadwal cron hPanel: tiap 10–15 menit. Paling banyak 50 email per jalan (`MAIL_FLUSH_LIMIT`), maks. 10 percobaan per email.
- Skrip yang sama menghapus email **terkirim** > 30 hari dan token reset kata sandi lama (> 1 hari).
- Output hanya angka (`dicoba=… terkirim=… gagal=…`); kode keluar 1 hanya bila DB gagal. Perlu variabel lingkungan yang
  sama dengan app (cron hPanel mungkin tidak mewarisi variabel app: cek; bila tidak, pakai berkas `.env` di folder app
  dengan izin `600`).
- Belum diverifikasi di Hostinger (ketersediaan cron untuk app Node, PATH `npm`).

## 10b. Cron & backup unggahan (R16) — DRAF

- Cron hPanel tiap jam: `cd ~/<folder-app> && npm run uploads:purge` — hapus unggahan tak tertaut > 24 jam, berkas yatim,
  dan (bila diatur) berkas lewat masa retensi. Output hanya angka; kode keluar 1 bila DB gagal.
- **Backup berkas ikut backup DB**: tabel `uploads` hanya menunjuk berkas; backup DB tanpa `UPLOAD_DIR` (atau sebaliknya)
  tidak bisa dipulihkan utuh. Tambahkan ke cron backup harian, mis.
  `tar -czf $HOME/backup/inapr-uploads-$(date +\%F).tar.gz -C $HOME inapr-uploads` (bersama dump DB, retensi sama 30 hari).
  Berkas = data pribadi (bukti pembayaran): simpan terbatas seperti dump DB.
- Pulihkan: dump DB + ekstrak arsip ke `UPLOAD_DIR` yang sama (path relatif di DB tetap cocok).

## 11. Rilis dan rollback

Rilis:
1. Tag commit rilis (`vYYYY.MM.DD`), backup DB, deploy dari hPanel (build + restart).
2. Bila ada migrasi baru: jalankan `npm run db:migrate` setelah build sukses, sebelum/bersamaan restart.
3. Uji asap: `/`, `/anggota`, `/api/public/members` (200 JSON), `/admin/login`, login + logout.

Rollback:
- Kode: deploy ulang tag/commit sebelumnya (hPanel: pilih branch/commit, atau `git revert` di branch rilis lalu deploy).
- Database: migrasi hanya maju. Bila migrasi baru merusak: pulihkan backup sebelum rilis (`docs/RUNBOOK.md`), lalu deploy kode lama.
  Data yang masuk setelah backup akan hilang — catat jam rilis.

## 12. Pemantauan

- Uptime eksternal (mis. UptimeRobot) tiap 5 menit: `https://inapr.org/` (200) dan `https://inapr.org/api/public/members`
  (200; **503 = DB tidak terjangkau**).
- Log app di hPanel: cari `[db]`, `[lib]`, `[api]`, `[admin-api]` (hanya label + kode, tanpa data pribadi). DB mati
  menghasilkan banyak baris `PublicDataError` (lihat audit R-06).
- Audit log aplikasi: `/admin/audit-log` (superadmin) — login, ekspor, perubahan data.
- Pemakaian CPU/RAM/proses di hPanel; restart otomatis bila app mati (cek fitur).

## 13. Batas sumber daya

- **Memori hash password**: scrypt N=2^15, r=8 ≈ 32 MiB per hash, maks. 2 hash bersamaan per proses → puncak ±64 MiB di atas
  pemakaian Next (±150–300 MB). Login lambat sengaja (±70 ms + padding 400 ms).
- **Pool DB**: `connectionLimit: 5`, antrean 100 per proses (`lib/db.ts`). Cek `max_user_connections` plan; N proses × 5 harus di bawahnya.
- **Cache**: data publik di-cache di memori proses (60 dtk); satu instance. Bila Hostinger menjalankan >1 proses, cache, rate limit,
  dan invalidasi admin tidak dibagi (perubahan admin bisa terlambat ≤ 60 dtk di proses lain).
- Badan permintaan: API publik ≤ 10 KB, login ≤ 2 KB, server action admin bawaan Next 1 MB.

## 14. Item tertunda terkait

T1 (plan), T7 (slide), T11 (deploy ini), T12 (SMTP sejak R15 dan unggah bukti bayar sejak R16 ada di kode; keduanya belum diuji di hosting), T13 (DRAFT_NOINDEX, VITE_SITE_URL), T14 (impor
anggota lama ke DB nyata). Rincian: `docs/LAUNCH-CHECKLIST.md`.

## Log verifikasi

| Tanggal | Langkah | Hasil | Oleh |
| --- | --- | --- | --- |
| — | (belum ada; dokumen belum diuji di Hostinger) | — | — |

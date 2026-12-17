# Audit keamanan (R9, 3 Des 2026)

Cakupan: app Next `web/` (situs + `/api/public/*` + `/admin` + `/api/admin/*`), konfigurasi produksi, rahasia di repo,
dependency; landing (`web/landing` = salinan `inapr-frontend`) **hanya dibaca** — temuannya dicatat di bagian akhir, tidak diperbaiki di sini.

Metode: permintaan HTTP sungguhan terhadap `next start` (build produksi, `NODE_ENV=production`) dengan
`npm run test:security` (skrip baru `scripts/security-audit.mjs`, 43 kasus) + regresi `test:api`, `test:auth`, `test:admin`,
`test:e2e-admin`, `test:e2e-admin-content`, `npm run e2e` (browser headless CDP), tes unit (148), telaah kode, grep rahasia,
`npm audit`.

**Batas penting: MySQL tidak tersedia saat audit.** Semua pemeriksaan yang butuh data di DB (login sukses nyata, IDOR dengan
data, XSS tersimpan di halaman berisi data, kunci akun di DB, pengurus vs superadmin di halaman nyata, logout mencabut baris
sesi) **TIDAK DIJALANKAN** lewat HTTP. Logikanya diuji unit (store memori bersemantik sama, renderToStaticMarkup) dan
skripnya sudah tertulis; jalankan ulang dengan MySQL sebelum rilis (lihat "Yang harus dijalankan ulang").

## Ringkasan

| Tingkat | Jumlah | Status |
| --- | --- | --- |
| Kritis | 0 | — |
| Tinggi | 0 | — |
| Sedang | 4 | terbuka: perlu keputusan/verifikasi di hosting (S-01, S-02, S-04); S-03 dimitigasi R14 (HSTS 1 minggu, kenaikan bertahap terbuka) |
| Rendah | 8 | 2 diperbaiki (R-01, R-02), 6 terbuka/diterima |
| Info | 6 | catatan |
| R15 (email & reset) | 6 kontrol + 2 risiko diterima | lihat bagian "R15 — Email SMTP & lupa kata sandi" |
| R16 (unggah bukti bayar) | 9 kontrol + 4 risiko diterima/terbuka | lihat bagian "R16 — Unggah bukti bayar" |

Hasil `npm run test:security` (server produksi lokal, tanpa DB): **LULUS 43, GAGAL 0**.

## Temuan

### Sedang

**S-01 — CSP belum ditegakkan (Report-Only, `'unsafe-inline'`)** · terbuka, keputusan manusia
- Bukti: header `Content-Security-Policy-Report-Only: default-src 'self'; script-src 'self' 'unsafe-inline'; …` di semua rute
  situs (`next.config.ts`); tanpa `report-uri`/`report-to`, jadi laporan pelanggaran tidak dikumpulkan. Admin hanya punya CSP
  `frame-ancestors 'none'` (ditegakkan).
- Dampak: bila suatu saat ada celah XSS, CSP tidak menahan. Saat ini mitigasi utama berlaku: React meng-escape semua teks,
  tidak ada `dangerouslySetInnerHTML` di `app/`/`lib/` (grep), API publik selalu JSON (`nosniff`), isi berita teks biasa.
- Rekomendasi: (1) admin: CSP ditegakkan dengan nonce per permintaan lewat `proxy.ts` (panduan Next
  `node_modules/next/dist/docs/01-app/02-guides/content-security-policy.md`; konsekuensi: halaman admin jadi dinamis penuh);
  (2) landing: ganti `'unsafe-inline'` dengan hash skrip inline hasil prerender (perubahan di inapr-frontend), lalu ubah header
  menjadi `Content-Security-Policy`. Perubahan besar → tidak dikerjakan di R9.

**S-02 — Rate limit di memori proses dan IP dari `X-Forwarded-For`** · terbuka, verifikasi di Hostinger
- Bukti: `lib/rate-limit.ts` (Map di memori), `lib/http.ts` `clientIp()` mengambil entri ke-`TRUST_PROXY_HOPS` dari kanan.
  Tes lokal (`test-api`, `security-audit`) sengaja memberi tiap kasus IP palsu lewat XFF dan server menerimanya karena tidak ada proxy.
- Dampak: bila port Node terjangkau langsung (tanpa proxy) atau proxy Hostinger **meneruskan** XFF klien tanpa menambahkan IP
  koneksi, batas per IP bisa dilewati (spam pendaftaran, tebak kata sandi dari banyak "IP"). Batas hilang saat restart.
  Login tetap terlindungi kunci akun 5× (di DB) dan limiter per email.
- Rekomendasi: setelah deploy, uji dengan `X-Forwarded-For` palsu (langkah 9 `docs/DEPLOY-HOSTINGER.md`) dan sesuaikan
  `TRUST_PROXY_HOPS`/`CLIENT_IP_HEADER`; jangan buka port Node langsung; bila spam muncul: limiter di tabel MySQL + Turnstile/captcha.

**S-03 — HSTS `includeSubDomains` 2 tahun** · **dimitigasi (R14)**, kenaikan bertahap terbuka
- Bukti awal: produksi mengirim `Strict-Transport-Security: max-age=63072000; includeSubDomains` (diverifikasi di `next start`).
- Dampak awal: setelah satu kunjungan, browser menolak HTTP ke **semua** subdomain `inapr.org` selama 2 tahun. Subdomain tanpa SSL
  (mis. layanan lama, email web) akan tidak bisa dibuka. Sulit ditarik kembali.
- R14 (keputusan pemilik proyek): `next.config.ts` kini mengirim `Strict-Transport-Security: max-age=604800` (1 minggu),
  **tanpa** `includeSubDomains` dan **tanpa** `preload`; hanya di produksi. CSP tetap Report-Only (tidak berubah).
- Rencana: naikkan bertahap setelah HTTPS stabil di **semua** subdomain: 1 minggu (`604800`) → 1 bulan (`2592000`) →
  6 bulan (`15552000`). `includeSubDomains`/`preload` hanya setelah inventaris subdomain selesai dan semuanya HTTPS.
  Tiap kenaikan: ubah `next.config.ts`, build, deploy, cek `curl -I`. Checklist: `docs/LAUNCH-CHECKLIST.md`.

**S-04 — Pengujian berbasis DB belum pernah berjalan** · terbuka (celah jaminan, bukan celah yang terbukti)
- Bukti: semua laporan R3–R9 menandai bagian DB "TIDAK DIJALANKAN"; `npm run e2e` 25 langkah DB tidak dijalankan.
- Dampak: kesalahan integrasi (SQL, transaksi, invalidasi cache, otorisasi di halaman berisi data) baru akan terlihat di staging.
- Rekomendasi: jalankan daftar di "Yang harus dijalankan ulang" pada MySQL lokal/staging sebelum rilis.

### Rendah

**R-01 — Header `X-Powered-By: Next.js`** · **diperbaiki**
- Bukti: perilaku bawaan Next (docs `poweredByHeader`); `next.config.ts` belum mematikannya.
- Perbaikan: `poweredByHeader: false` (+ `productionBrowserSourceMaps: false` eksplisit). Diverifikasi: header tidak ada di 9 kelas
  rute; `.map` chunk klien 404 dan chunk tanpa `sourceMappingURL`.

**R-02 — `/robots.txt` dan `/sitemap.xml` 404 di akar domain** · **diperbaiki**
- Bukti: landing menulis `robots.txt` ke `public/landing/` sehingga hanya ada di `/landing/robots.txt`; crawler hanya membaca
  `/robots.txt`. Saat rilis, sitemap juga tak terjangkau.
- Perbaikan: rewrite `beforeFiles` `/robots.txt` → `/landing/robots.txt`, `/sitemap.xml` → `/landing/sitemap.xml`
  (draf: robots `Disallow: /`, sitemap tidak ada → 404). Diverifikasi di e2e: `/robots.txt` 200 `text/plain`.

**R-03 — Ekspor CSV berisi email (peserta DAN anggota)** · diterima: keputusan pemilik proyek (R8 peserta, R14 anggota)
- Bukti: `GET /api/admin/participants/export` kolom `nama,email,institusi,status_kehadiran,terdaftar`;
  sejak R14 `GET /api/admin/members/export` kolom `nama,institusi,email,status,tahun` (tetap tanpa `member_id` dan nomor lama).
- Keputusan R14: email ikut di **kedua** ekspor (diseragamkan) atas keputusan pemilik proyek, agar pengurus bisa menghubungi
  anggota/peserta dari satu berkas.
- Mitigasi: hanya admin yang login (`requireAdminApi` di server; tanpa sesi 401, metode lain 405), GET dengan cookie
  `SameSite=Strict` (tidak bisa dipicu/dibaca lintas situs), respons `no-store`, setiap ekspor dicatat di `audit_log`
  (aksi + jumlah baris saja, tanpa isi data), **semua** sel termasuk email dinetralkan dari formula injection (awalan `'`).
- Catatan retensi/privasi: berkas CSV yang diunduh berisi data pribadi di luar kendali aplikasi. Pengurus wajib menyimpannya
  hanya selama diperlukan, tidak membagikannya di luar pengurus, dan menghapusnya setelah dipakai. `/privasi` harus
  menyebut bahwa pengurus mengolah email anggota dan peserta (termasuk lewat ekspor), beserta masa retensi dan hak hapus:
  teks final = **T4** (masih draf).

**R-04 — `TRACE /` dijawab 500 "Internal Server Error"** · terbuka (perilaku Next)
- Bukti: `curl -X TRACE` → 500 teks pendek, tidak menggemakan permintaan, tanpa stack. Tidak berbahaya; menambah baris log.
- Rekomendasi: blokir metode selain GET/HEAD/POST/OPTIONS di reverse proxy bila Hostinger mengizinkan.

**R-05 — Pemeriksaan asal (CSRF) jatuh ke header `Host` bila `APP_ORIGIN` kosong** · terbuka, konfigurasi
- Bukti: `lib/http.ts` `isAllowedOrigin` dan `lib/auth/request-guard.ts` membandingkan `Origin` dengan `APP_ORIGIN` atau `Host`
  (host saja, tanpa skema). Di belakang proxy, `Host` bisa berupa alamat internal → mutasi admin sah ditolak 403; sebaliknya
  perbandingan tanpa skema menerima `http://inapr.org` untuk situs https (hanya relevan bila penyerang menguasai HTTP di host yang sama).
- Mitigasi: `Sec-Fetch-Site`, cookie `SameSite=Strict`, HSTS. Rekomendasi: `APP_ORIGIN=https://inapr.org,https://www.inapr.org` wajib di produksi.

**R-06 — Log membanjir saat DB mati** · terbuka (diterima)
- Bukti: tiap GET publik gagal mencetak ±6 baris (`⨯ Error [PublicDataError]` + stack path chunk, tanpa data pribadi); 1.500
  permintaan → 12.000 baris. Perilaku `use cache` Next (dicatat R4).
- Rekomendasi: pantau ukuran log di hPanel; pemantauan uptime memberi tahu lebih cepat daripada log.

**R-07 — Batas ukuran badan server action = bawaan Next** · terbuka (diterima)
- Bukti: server action 3 MB tanpa sesi → 307 ke login (proxy menolak sebelum diproses). Dengan sesi, batas bawaan Next (1 MB) berlaku;
  formulir admin kecil. Tidak ada unggah berkas (T12).

**R-08 — Sesi admin bisa dipakai 7 hari (mutlak), menganggur 8 jam** · diterima
- Wajar untuk panel kecil; logout dan nonaktifkan akun mencabut sesi (logika diuji unit; terhadap DB TIDAK DIJALANKAN).

### Info

- **I-01** `npm audit --omit=dev` dan `npm audit` (penuh): **0 kerentanan** di `web` maupun `web/landing` (3 Des 2026).
- **I-02** Rahasia: grep seluruh `web` dan `inapr-frontend` (tanpa node_modules/.next/dist) untuk kunci/password/token/string koneksi,
  JWT (`eyJ…`), kunci privat, AWS, `postgres://`/`mysql://` dengan kredensial → tidak ada. Riwayat git kedua repo (`git log --all -p`)
  → 0 pola rahasia; satu-satunya berkas env yang pernah/sedang di-track: `.env.example` (`web/landing/.env.example`,
  `inapr-frontend/.env.example`, `web/.env.example` belum di-track), isinya nilai contoh. Password di `scripts/test-*.mjs` dan
  `tests/auth.unit.test.ts` adalah data uji palsu. `web/.env.local` tidak ada.
- **I-03** Sisa Supabase: tidak ada di kode `web` (selain `web/landing`, lihat L-01).
- **I-04** `experimental.agentFeedback` · **dihapus (R14)**. Dulu `true` di `next.config.ts` (hanya `next dev`): membuat Next
  menulis blok di `AGENTS.md` yang meminta agen AI mengirim laporan ke Next.js. Opsi dan blok `experimental` kini dihapus;
  `AGENTS.md` tidak berubah (`git diff AGENTS.md` kosong).
- **I-05** Host header: `GET /admin` dengan `Host: evil.example` → `Location: /admin/login` (relatif), tidak ada pengalihan ke host asing.
- **I-06** Konfigurasi produksi: `next start` = `NODE_ENV=production`; halaman galat generik (tanpa `error.message`/stack di
  `app/admin/error.tsx`, `(panel)/error.tsx`); log aplikasi hanya label + nama kelas galat (`grep console.` di `lib/`, `app/`);
  log server selama audit (12.048 baris) tanpa `@`, password, atau cookie.

## R15 — Email SMTP & lupa kata sandi (8 Des 2026)

Fitur baru: `nodemailer` (satu-satunya dependency baru), antrean `email_outbox`, halaman `/admin/antrean-email`,
`/admin/lupa-sandi` + `/admin/atur-ulang/[token]`, `npm run mail:flush`. Diuji dengan server SMTP TIRUAN lokal
(`tests/helpers/fake-smtp.mjs`); **belum diuji dengan SMTP nyata** (LAUNCH-CHECKLIST D).

Kontrol:
- **E-01 Header injection**: subjek tetap tanpa nilai pengguna + `headerSafe` (CR/LF/kontrol dibuang); penerima tunggal divalidasi
  ketat (tanpa CR/LF, koma, titik koma, sudut, kutip; `EADDRESS`); `MAIL_FROM`/`MAIL_REPLY_TO` divalidasi saat konfigurasi.
  Tes: nama/alasan/subjek berisi `

Bcc:` → satu RCPT, tanpa header Bcc, satu Subject (unit, test:db, e2e).
- **E-02 XSS di email**: nama, alasan, Member ID, tautan di-escape di HTML; tanpa gambar, pelacak, CSS/aset eksternal.
- **E-03 Data pribadi**: log mailer hanya jenis + id antrean + kode galat singkat (`ECONNECTION`, `EENVELOPE 550`), tidak pernah
  alamat/isi/pesan galat mentah; kolom `galat` di DB sama. Halaman antrean tanpa isi email, penerima disamarkan. Retensi: email
  terkirim dihapus 30 hari (`mail:flush`). Tanpa SMTP tidak ada yang disimpan.
- **E-04 Penyalahgunaan sebagai pengirim spam**: formulir publik TIDAK memicu email (siapa pun bisa mengetik alamat orang lain).
  Email hanya dari aksi admin terautentikasi dan reset admin (hanya ke alamat akun admin aktif yang ada; rate limit per IP/email).
- **E-05 Reset kata sandi**: token 256 bit, hanya SHA-256 di DB, 30 menit, sekali pakai (transaksi `FOR UPDATE`; paralel → tepat satu),
  permintaan baru membatalkan token lama; jawaban permintaan identik + durasi diratakan + email setelah respons (tidak membocorkan
  akun); tautan dari `APP_ORIGIN`, bukan header Host (anti peracunan tautan); membuka halaman tidak memakai token (pemindai email);
  sukses → kebijakan R6, buka kunci, cabut SEMUA sesi, audit; tanpa SMTP/APP_ORIGIN fitur nonaktif (tanpa token).
- **E-06 Transport**: `requireTLS` bila `SMTP_SECURE` bukan true dan host bukan loopback; `disableFileAccess`/`disableUrlAccess`;
  batas waktu koneksi 10 dtk / soket 20 dtk; kirim setelah respons (`after()`), jadi SMTP lambat tidak menahan panel.

Risiko diterima / terbuka:
- **E-R1** Rate limit reset di memori proses (sama dengan login dan POST publik): hilang saat restart, tidak dibagi antar-proses.
- **E-R2** Email reset tidak diantrekan (isi memuat token; menyimpannya di DB mengalahkan "hanya hash"). Gagal kirim → pengguna
  meminta ulang. Email antrean (disetujui/ditolak) menyimpan alamat + isi sampai terkirim (+30 hari): data pribadi, masuk cakupan
  backup; `failed` yang tidak pernah terkirim tidak dihapus otomatis — tinjau berkala di `/admin/antrean-email`.
- Antrean ditulis SETELAH transaksi verifikasi (bukan di transaksi yang sama): bila DB gagal tepat di antara keduanya, email itu
  hilang (dicatat di log; aksi admin tetap sukses). Diterima untuk skala INAPR.

## R16 — Unggah bukti bayar (9 Des 2026)

Fitur baru: `POST /api/public/uploads` (publik, tanpa login), tabel `uploads` (migrasi 003), penyimpanan di `UPLOAD_DIR`,
`GET /admin/berkas/[id]`, `npm run uploads:purge`. Tanpa dependency baru. Diuji: unit (19), test:db (8), test:api, e2e (k).

Risiko & mitigasi:
- **U-01 Berkas berbahaya / salah jenis** (HTML/SVG/EXE berlabel .png, Content-Type palsu): jenis dari MAGIC BYTES + struktur
  minimal (PNG IHDR/IEND, JPEG SOI/EOI, PDF header/`%%EOF`); ekstensi, nama, dan Content-Type klien diabaikan; hanya JPEG/PNG/PDF.
- **U-02 Polyglot sederhana** (tanda tangan gambar + HTML; gambar berisi `<script>`; data setelah IEND): ditolak 415. PDF dengan
  `/JavaScript`, `/JS`, `/Launch`, `/EmbeddedFile`, `/RichMedia`, `/XFA`, `/SubmitForm`, `/ImportData` (termasuk nama ber-`#xx`) ditolak.
  Batas: aliran PDF terkompresi tidak diperiksa; JPEG dengan data ekor biner diterima (foto ponsel) — mitigasi saat penyajian (U-05).
- **U-03 Path traversal / nama berkas jahat** (`../`, NUL, kutip, sangat panjang, HTML di nama): nama asli tidak pernah dipakai,
  disimpan, atau dicatat; nama di disk acak 128 bit; path relatif divalidasi pola + harus tetap di dalam `UPLOAD_DIR`;
  `Content-Disposition` dibangun dari id server (ASCII). XSS lewat nama berkas: tidak ada tempat nama itu dirender.
- **U-04 DoS / pengisian disk**: batas 2 MB dibaca streaming (Content-Length berlebih → 413 tanpa membaca; chunked dihentikan),
  satu berkas per permintaan, rate limit IP 2/menit + 5/jam, kuota global unggahan belum tertaut (200 berkas / 100 MB),
  purge 24 jam. Proxy Next (`proxy.ts`) tidak mencakup `/api/public/*` (tidak ada buffering ganda).
- **U-05 Penyajian**: UPLOAD_DIR tidak pernah disajikan langsung (di luar `public/` dan folder app; ditolak bila di dalamnya);
  hanya lewat `/admin/berkas/[id]` dengan sesi admin, mime hasil deteksi, `nosniff`, `Content-Security-Policy: sandbox;
  default-src 'none'` (skrip/plugin/permintaan keluar mati walau berkas lolos sebagai polyglot), `no-store`, CORP same-origin,
  `X-Frame-Options: DENY`; tautan admin `noopener noreferrer`.
- **U-06 Akses**: tanpa sesi → login; sesi palsu → 401; unggahan `temp` (belum tertaut) tidak bisa dibuka siapa pun; id 128 bit
  tidak bisa ditebak dan tetap tidak memberi akses publik. Setiap akses diaudit (`upload.view`/`upload.download`), gagal audit → ditolak.
- **U-07 Integritas**: ukuran + SHA-256 disimpan saat unggah dan dicek saat dibaca (berkas diganti di disk → tidak disajikan).
- **U-08 CSRF / CORS / cookie**: cek `Origin`/`Sec-Fetch-Site` sama dengan POST publik lain; tanpa header CORS; tanpa Set-Cookie.
- **U-09 Enumerasi email lewat `bukti_bayar_id`**: id diperiksa sebelum cek email duplikat (jawaban 400 identik); pada email
  duplikat unggahan dihapus sehingga memakai ulang id memberi jawaban sama untuk email baru maupun lama.
- Log: hanya `[api] uploads tolak: <alasan>` / `[uploads] …` (tanpa nama berkas, isi, IP, path UPLOAD_DIR) — diuji test:db & e2e.

Risiko diterima / terbuka:
- **U-R1 Tanpa antivirus.** Berkas tidak dipindai malware. Mitigasi: jenis terbatas, CSP sandbox, pengurus diminta tidak membuka
  berkas mencurigakan dan memakai penampil yang diperbarui. Bila perlu: ClamAV di hosting (di luar cakupan).
- **U-R2 PDF inline** bisa tidak tampil di Chrome karena CSP `sandbox` → pakai Unduh (berkas lalu dibuka di luar konteks situs).
- **U-R3 Rate limit & kuota di memori/DB satu proses** (sama dengan POST publik lain): reset saat restart; banyak IP bisa
  memenuhi kuota temp → unggah 503 sementara (formulir tetap bisa dikirim dengan tautan/tanpa berkas).
- **U-R4 Data pribadi di disk**: bukti bayar bisa memuat nama/rekening. Retensi opsional (`UPLOAD_RETENTION_DAYS`), backup
  harus diperlakukan sama dengan dump DB; berkas pendaftaran yang dihapus baru hilang dari disk saat purge berikutnya (≤ 1 jam).
- Batas badan permintaan proxy hosting belum diketahui (T11).

## Hasil pemeriksaan per area (bukti HTTP, tanpa DB)

| Area | Pemeriksaan | Hasil |
| --- | --- | --- |
| Auth | 28 halaman `/admin/**` tanpa sesi → 307 `/admin/login` + `no-store` | lulus |
| Auth | 28 halaman dengan cookie palsu berformat benar → tanpa tabel/panel/detail teknis | lulus |
| Auth | 5 rute `/api/admin/*` × GET/POST/PUT/DELETE tanpa sesi → 401/403/405, tidak pernah 200/5xx | lulus |
| Auth | server action `POST /admin/anggota` tanpa sesi → 307 login (tidak dijalankan) | lulus |
| Auth | cookie sesi: `__Host-`, `Secure`, `HttpOnly`, `SameSite=Strict`, `Path=/`, tanpa `Domain` | lulus |
| Auth | fixation (token baru setiap login, cookie lama diabaikan), lockout 5×/15 mnt, pesan identik | unit lulus; HTTP+DB TIDAK DIJALANKAN |
| Otorisasi | 28 page memanggil `requireAdmin`/`requireRole('superadmin')`; semua aksi `authorizeAction()` (akun & nomor: superadmin) | telaah kode + unit lulus |
| Otorisasi | pengurus → `/admin/akun`, `/admin/pengaturan-nomor`, `/admin/audit-log` ditolak | TIDAK DIJALANKAN (DB) |
| IDOR | panel satu tenant (semua admin melihat semua data; peran membatasi fitur); id di URL/aksi divalidasi pola angka, tak ada → 404; akun sendiri tak bisa diubah lewat aksi akun | telaah kode + unit; HTTP+DB TIDAK DIJALANKAN |
| 404 vs 403 | `/api/admin/<ada>` vs `/api/admin/<tidak ada>` tanpa sesi → 401 identik; API publik id tak ada/tak terbit/bukan angka → 404 seragam | lulus (publik dengan DB: TIDAK DIJALANKAN) |
| CSRF | 5 rute mutasi × Origin asing / `null` / tanpa Origin / prefiks host / cross-site / same-site subdomain → 403; form urlencoded lintas situs 403; preflight tanpa ACAO | lulus (30+2 kasus) |
| SQLi | 7 muatan × path id/slug (GET & POST) → 404 sebelum query; query string diabaikan; `SLEEP()` tidak menunda; badan POST → 400/429/503, tanpa 500/bocoran | lulus |
| SQLi | telaah: semua query `?` terparameter; nama kolom dinamis hanya dari daftar tetap di kode; `LIMIT` konstanta/angka tervalidasi | lulus |
| XSS | slug `<script>` → 404 JSON; path 404 dan `/admin/login?error=` tidak menggemakan; tanpa `dangerouslySetInnerHTML` | lulus; XSS tersimpan di halaman berisi data: unit lulus, HTTP+DB TIDAK DIJALANKAN |
| CSV injection | `= + - @ tab CR`, spasi awal → diawali `'`; dikutip; berlaku untuk SEMUA sel termasuk email (R14) | unit lulus |
| Header injection | CRLF di path/query (4 pola) → tidak ada header baru; `Content-Disposition` hanya dari tanggal/angka | lulus |
| Open redirect | 8 pola (`//evil`, `/\evil`, `%2F%2F`, `?next=`/`redirect=`/`returnTo=`) → tidak ada Location ke host asing; app tidak punya parameter tujuan | lulus |
| Berkas sensitif | 25 path (`.env*`, `.git`, `package.json`, `db/*.sql`, `lib/*.ts`, traversal `%2e%2e`/`..%2f`) → tidak tersaji | lulus |
| Kebocoran data | API publik hanya kolom kontrak (`lib/public-contract.ts`); galat JSON ≤ 200 karakter tanpa SQL/stack/path | lulus (bentuk dengan data nyata: TIDAK DIJALANKAN) |
| Ukuran badan | publik > 10 KB → 413; login > 2 KB → 413 | lulus |
| Rate limit | POST publik ke-6/menit per IP → 429 + `Retry-After`; login IP/email (test:auth) | lulus |
| Header | nosniff, `X-Frame-Options: DENY`, Referrer-Policy, Permissions-Policy, CSP-RO (situs), `frame-ancestors 'none'` (admin), HSTS (produksi), tanpa `X-Powered-By`; `/admin` & `/api/admin` `no-store` + `noindex, nofollow`; `/api/*` `X-Robots-Tag: noindex`; aset immutable | lulus (9 kelas rute) |

## Temuan landing (hanya dibaca; perbaiki di inapr-frontend, lalu sync R2)

- **L-01 (rendah)** Jalur Supabase masih ada di landing (`src/data/api.ts` mode b, `src/env.d.ts`, `src/lib/slides.ts`,
  `.env.example` `VITE_SUPABASE_URL/ANON_KEY`). Tidak aktif pada build embed (produksi → same-origin `/api/public/*`, diverifikasi
  di bundel), tetapi kode mati dan bisa salah konfigurasi di demo Vercel. Saran: hapus.
- **L-02 (rendah, dokumen)** `KONTRAK-DATA.md` (inapr-frontend = web/landing, identik) belum memuat 7 deviasi di `docs/API.md`.
  Perilaku landing **sudah konsisten**: `src/lib/submit.ts` memetakan 503/403/404/405 → "belum aktif" (tanpa sukses palsu),
  400 → pesan server sebagai teks, 429 → "terlalu banyak"; field opsional yang absen ditangani (`raw.tanggal_selesai`,
  `raw.ringkasan`); `tahun_daftar` dikirim `Number(...)`; honeypot `alamat_web` hanya di klien. Saran: perbarui kontrak.
- **L-03 (info)** `RootFallback` memakai `dangerouslySetInnerHTML` untuk HTML prerender milik sendiri (ditangkap sebelum hidrasi);
  JSON-LD dari konstanta build. Aman selama prerender tidak memuat data pengguna.
- **L-04 (kinerja)** Beranda mem-*prefetch* `engine-*.js` (three.js) 561 KB / 141 KB gzip; `bootstrap-*.js` 257 KB / 81 KB gzip. Masuk T10.
- **L-05 (rilis)** Banner "DRAF LAYOUT: ISI MASIH PLACEHOLDER (LOREM IPSUM)", meta `robots noindex`, `robots.txt Disallow: /` —
  dicabut lewat `DRAFT_NOINDEX` (lihat `docs/LAUNCH-CHECKLIST.md`).
- **L-06 (proses)** `inapr-frontend` masih punya perubahan R1 yang belum di-commit; `web/landing` identik dengan working tree itu
  (`diff -rq` kosong). Commit R1 dulu agar sumber dan salinan bisa dilacak.

## Yang harus dijalankan ulang dengan MySQL (sebelum rilis)

```
# .env.local berisi DB_* lokal (lihat .env.example)
npm run test:db                 # integrasi lib (ID atomik, duplikat, approve paralel, kolom privat)
npm run e2e                     # DB uji terpisah *_e2e_test: (c) daftar->setujui, (d) peserta, (e) Draft/Terbit, (f) peran+logout
npm start  &&  npm run test:api && npm run test:auth && npm run test:admin && npm run test:e2e-admin && npm run test:e2e-admin-content
npm run test:security           # ulangi audit HTTP
npm run perf                    # termasuk jumlah query & EXPLAIN
```
Catatan: `test:api/auth/admin/e2e-admin*` memakai DB di `DB_NAME` (data uji `*.example` dibuat lalu dihapus); `e2e` dan
`test:db` membuat DB terpisah berakhiran `_test`.

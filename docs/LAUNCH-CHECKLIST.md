# Checklist rilis (launch) situs INAPR

Centang hanya setelah dibuktikan (tanggal + nama di kolom catatan). Perubahan landing dilakukan di **inapr-frontend**, lalu
sync ke `web/landing` (README, bagian "Alur sync landing") dan build ulang `web`. Hosting: `docs/DEPLOY-HOSTINGER.md` (DRAF).

## A. Mesin pencari, URL, berbagi

- [ ] `DRAFT_NOINDEX = false` di `inapr-frontend/config/seo-plugin.ts` (mencabut meta `robots noindex`, `robots.txt Disallow: /`, dan
      mengaktifkan sitemap). Halaman yang memang tidak diindeks (formulir, 404) tetap noindex lewat `config/pages.json`. (T13)
- [ ] Isi `VITE_SITE_URL=https://inapr.org` (tanpa slash akhir) sebagai variabel **saat build** di hosting; build ulang. (T13)
- [ ] Hapus header draf `X-Robots-Tag: noindex, nofollow` di `inapr-frontend/vercel.json` bila demo Vercel ikut dipakai/diindeks.
      App Next tidak memasang noindex untuk rute situs; `/api/*` dan `/admin` sengaja tetap noindex.
- [ ] `https://inapr.org/robots.txt` 200 tanpa `Disallow: /`, menyebut sitemap (rewrite akar → `/landing/robots.txt` sudah ada, R9).
- [ ] `https://inapr.org/sitemap.xml` 200, semua URL memakai domain final dan rute bersih (`/anggota`, bukan `/landing/anggota.html`).
- [ ] Tag kanonik + `og:url` absolut ke domain final di setiap halaman; `og:image` absolut, 1200×630, tampil di pratinjau
      (WhatsApp/LinkedIn/Facebook Sharing Debugger).
- [ ] Redirect URL lama diuji di produksi: `index.html`, `welcome.html` → `/`; `activities.html`, `conferences.html` → `/kegiatan`;
      `contact.html` → `/kontak`; `memberlist.html` → `/anggota`; `webinar.html` → `/webinar` (semua 301). PDF lama: putuskan (T7).
- [ ] `www` ↔ apex: satu kanonik, yang lain 301.

## B. Konten

- [ ] Hapus banner "DRAF LAYOUT: ISI MASIH PLACEHOLDER (LOREM IPSUM)" dan semua teks lorem/placeholder (komponen `Placeholder`,
      `Section`, kamus `src/i18n/*`). (T9)
- [ ] Kontak resmi (email/telepon) di `/kontak` dan footer. (T3)
- [ ] Teks final `/privasi`: retensi, lokasi server, hak hapus, pengolahan email peserta (ekspor CSV berisi email). (T4)
- [ ] Biaya dan ketentuan keanggotaan di `/daftar`. (T5)
- [ ] Visi-misi dan struktur pengurus. (T6)
- [ ] Halaman wajib saat launch ditetapkan; halaman lain disembunyikan dari navigasi. (T8)
- [ ] Terjemahan Inggris ditinjau penutur yang paham konteks. (T9)
- [ ] PDF slide webinar: lokasi hosting dan `VITE_SLIDES_BASE_URL`; tautan slide di `/webinar` dicek satu per satu. (T7)
- [ ] Alamat organisasi di JSON-LD (`config/seo-plugin.ts`) benar.

## C. Data dan akun

- [ ] DB produksi: `npm run db:migrate` sukses; **tidak ada data seed** (`db:seed:dev` tidak pernah dijalankan di produksi). Bila
      terlanjur: hapus baris contoh (`*@contoh.example`, `INAPR-2025-00x`, slug `berita-contoh-*`, kegiatan/arsip/publikasi "Contoh").
- [ ] Impor anggota lama ke DB nyata setelah meninjau laporan R5 (`npm run import:legacy -- <csv> --apply`, backup dulu). (T14)
- [ ] Akun admin nyata: ≥ 2 superadmin milik pengurus berbeda (BR-19); tidak ada akun uji (`*.example`) di tabel `admins`.
- [ ] Semua admin sudah mengganti password sementara (`/admin/kata-sandi`).
- [ ] Berita/kegiatan/publikasi pertama diisi dan berstatus Terbit; daftar publik tampil di landing (bukan data lokal).

## D. Keamanan dan operasi

- [ ] `APP_ORIGIN` produksi diisi (`https://inapr.org,https://www.inapr.org`); login + aksi admin berhasil (tidak 403).
- [ ] SSL aktif, HTTP → HTTPS. HSTS (audit S-03, R14): rilis dengan `max-age=604800` (1 minggu) **tanpa** `includeSubDomains`
      dan **tanpa** `preload`. Naikkan bertahap setelah HTTPS stabil di semua subdomain: 1 minggu → 1 bulan (`2592000`) →
      6 bulan (`15552000`); `includeSubDomains`/`preload` hanya setelah inventaris subdomain selesai. Catat tanggal tiap kenaikan.
- [ ] Proxy/IP klien diverifikasi (DEPLOY langkah 9); `TRUST_PROXY_HOPS` sesuai.
- [ ] `npm run test:security` terhadap **staging** lulus; `npm audit --omit=dev` 0 kerentanan tinggi/kritis.
- [ ] Keputusan CSP (audit S-01): tetap Report-Only untuk rilis pertama atau ditegakkan.
- [ ] Backup DB terjadwal berjalan **dan pemulihan sudah diuji sekali** (`docs/RUNBOOK.md`).
- [ ] Pemantauan uptime aktif untuk `/` dan `/api/public/members`.
- [ ] Rahasia (password DB, akun GitHub/Hostinger/domain) tercatat di pengelola sandi organisasi, dipegang ≥ 2 orang (BR-19).
- [ ] **Email (R15)**: domain pengirim `MAIL_FROM` punya **SPF** (TXT `v=spf1 …` mencakup server SMTP), **DKIM** (kunci dari
      penyedia SMTP, selector terpasang di DNS) dan sebaiknya **DMARC** (`_dmarc`, mulai `p=none` + laporan, lalu naikkan).
      Cek dengan alat pemeriksa header (mis. kirim ke Gmail → "Show original": SPF/DKIM/DMARC = PASS).
- [ ] **Tes kirim email nyata** di produksi/staging dengan `SMTP_*` asli: (1) setujui pendaftaran uji milik pengurus → email
      berisi Member ID tiba, bukan di spam; (2) tolak pendaftaran uji → alasan tampil benar (karakter `<`/`&` tidak rusak);
      (3) "Lupa kata sandi?" untuk akun admin sendiri → tautan bekerja sekali, kedaluwarsa 30 menit, sesi lama tercabut;
      (4) `/admin/antrean-email` status Terkirim; (5) cron `npm run mail:flush` terjadwal dan log-nya hanya angka.
- [ ] Log app setelah tes email: tidak ada alamat email/token (hanya `[mailer]` + jenis + kode galat).
- [ ] **Unggah bukti bayar (R16)**: `UPLOAD_DIR` produksi absolut, persisten, DI LUAR folder deploy dan `public_html`, bisa
      ditulis Node; `https://<domain>/<path-uploads>` TIDAK menyajikan apa pun. Uji nyata: unggah JPG, PNG, PDF kecil lewat
      `/daftar` → pendaftaran Pending → "Lihat bukti" (gambar tampil; PDF lewat Unduh) → audit `upload.view`. Berkas 3 MB →
      pesan "lebih dari 2 MB" (bukan galat proxy HTML). Tanpa sesi → login.
- [ ] Cron `npm run uploads:purge` (tiap jam) dan **backup `UPLOAD_DIR` ikut backup DB** harian; uji pemulihan keduanya sekali.
- [ ] Keputusan retensi berkas bukti bayar (`UPLOAD_RETENTION_DAYS`) + teks `/privasi` final (T4) menyebut berkas bukti bayar.
- [ ] Diterima: TIDAK ada pemindaian antivirus untuk unggahan (AUDIT-KEAMANAN U-R1); pengurus tidak membuka berkas mencurigakan.
- [ ] Semua tes dengan MySQL dijalankan dan lulus: `npm run test:db`, `npm run e2e`, `test:api`, `test:auth`, `test:admin`,
      `test:e2e-admin`, `test:e2e-admin-content` (sampai R9 belum pernah dijalankan dengan DB — audit S-04).

## E. Kinerja dan privasi pengguna

- [ ] Tes performa di HP kelas bawah / throttling 4G lambat: beranda, `/anggota`, `/daftar` (LCP, interaksi). Perhatikan chunk
      three.js 561 KB (141 KB gzip) yang di-prefetch di beranda. (T10)
- [ ] Cookie: situs publik tidak memasang cookie; satu-satunya cookie = sesi admin (esensial) → tidak perlu banner persetujuan.
      Bila kelak menambah analitik/embed pihak ketiga (YouTube), tinjau ulang dan perbarui `/privasi`.
- [ ] Formulir pendaftaran & peserta: centang persetujuan privasi wajib, pesan galat jelas, tidak ada sukses palsu saat API mati.
- [ ] Email persetujuan/penolakan aktif (SMTP, R15) — bila `SMTP_HOST` belum diisi saat rilis, umumkan di formulir bahwa konfirmasi
      dikirim manual. Formulir publik sengaja TIDAK mengirim email konfirmasi otomatis (anti penyalahgunaan; lihat ADMIN-PANEL).

## Tabel "Ditunda" (00-RUTE.md) — status per 3 Des 2026 (R9)

| # | Item | Menunggu | Status |
| --- | --- | --- | --- |
| T1 | Konfirmasi plan Hostinger (Business/Cloud untuk Node.js) | dosen | Belum. Dokumen deploy masih DRAF/BELUM DIVERIFIKASI |
| T2 | Cek UI admin teman (gabungkan, bukan buat ulang) | kamu tanya teman | Belum diketahui. Panel admin R7–R8 sudah dibuat; bandingkan sebelum rilis |
| T3 | Email/telepon resmi `/kontak` | mentor | Belum |
| T4 | Teks final `/privasi` | mentor/pengurus | Belum (tambahkan pengolahan email peserta) |
| T5 | Biaya dan ketentuan keanggotaan | mentor | Belum |
| T6 | Visi-misi dan struktur pengurus | mentor | Belum |
| T7 | Lokasi PDF slide (`VITE_SLIDES_BASE_URL`) | keputusan | Belum |
| T8 | Halaman wajib saat launch | mentor | Belum |
| T9 | Ganti lorem/placeholder; tinjau terjemahan EN | T3–T6 | Belum (banner draf masih tampil) |
| T10 | Tes performa HP lama + perf Batch 3 (F09, F06) + audit tertunda | kamu | Belum. R9 hanya mengukur server lokal (`npm run perf`) |
| T11 | Deploy ke Hostinger | T1 | Belum. Draf langkah: `docs/DEPLOY-HOSTINGER.md` |
| T12 | SMTP nyata + unggah bukti bayar | T1 | Kode siap: SMTP + antrean + lupa kata sandi (R15, SMTP tiruan) dan unggah bukti bayar (R16, UPLOAD_DIR lokal sementara). Belum diuji di hosting (SMTP nyata, UPLOAD_DIR persisten, batas badan proxy) |
| T13 | Saat rilis: matikan `DRAFT_NOINDEX`, isi `VITE_SITE_URL`, cek sitemap/robots/OG | T8, T11 | Belum. Prasyarat web siap: rewrite `/robots.txt` & `/sitemap.xml` (R9) |
| T14 | Impor anggota lama ke DB nyata (`--apply`) | kamu, setelah tinjau laporan R5 | Belum. Skrip + dry-run offline siap (R5) |

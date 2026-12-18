# Redesain & Rebuild Website INAPR (Indonesian Association for Pattern Recognition)

Repositori resmi untuk pengembangan ulang (*rebuild*) website resmi **INAPR** (`inapr.org`) dari nol. Proyek ini bertujuan untuk menyediakan pusat informasi, komunikasi, dan manajemen keanggotaan yang modern bagi komunitas pengenalan pola di Indonesia.

## 📌 Latar Belakang Proyek
Website INAPR sebelumnya mengalami kendala teknis di mana pengurus kehilangan akses ke seluruh *repository*, database, dan sistem lama. Oleh karena itu, proyek ini dibangun kembali menggunakan arsitektur modern, aman, dan mudah dikelola secara mandiri oleh pengurus melalui panel admin.

---

## 👥 Tim Pengembang & Pembagian Peran
Proyek ini dikerjakan secara kolaboratif dengan pembagian peran yang jelas:
*   **Syifa Azzahra (Backend & Database):** Perancangan database, logika sistem, manajemen autentikasi/login, sistem penomoran otomatis (Member ID, sertifikat, invoice), serta integrasi pengiriman email otomatis.
*   **Sebastian Augustino Lie (Frontend & Desain):** Perancangan antarmuka pengguna (UI/UX), tata letak halaman publik (Beranda, Profil, Konferensi, Webinar, Member List), desain kartu anggota, templat sertifikat, dan responsivitas perangkat.
*   **Fitri Sahwalia (Admin, Data, & Dokumen):** Pengarsipan data lama, migrasi konten, perancangan alur panel admin, manajemen verifikasi data anggota/pembayaran, serta dokumentasi dan pelatihan pengurus.

---

## 🚀 Roadmap Pengembangan
Pengembangan website dibagi menjadi 6 fase utama:
1.  **Fase 0 (Persiapan):** Arsip web lama, penentuan *tech stack*, pembagian peran, dan inisialisasi repositori.
2.  **Fase 1 (Fondasi):** Perancangan database, sistem *login* pengurus, dan kerangka panel admin dasar.
3.  **Fase 2 (Halaman Publik & Migrasi):** Pembangunan halaman statis/dinamis (Beranda, Profil, Kontak, Kalender, Member List) dan migrasi data lama.
4.  **Fase 3 (Keanggotaan):** Pengembangan formulir pendaftaran anggota, unggah bukti bayar manual, form registrasi webinar, dan arsip kegiatan.
5.  **Fase 4 (Kartu & Sertifikat):** Otomasi pembuatan *Member ID*, kartu anggota digital, sertifikat kegiatan, nomor invoice, dan pengiriman email otomatis.
6.  **Fase 5 (Uji & Serah Terima):** Pengujian sistem secara menyeluruh (*UAT*), dokumentasi teknis, pelatihan pengurus, dan serah terima aset atas nama INAPR.

---

## Tech Stack
*   **App:** Next.js 16.4.6 (App Router), React 19, TypeScript strict, Tailwind CSS 4
*   **Database:** MySQL 8 / MariaDB lewat Drizzle ORM (`drizzle-orm` + `mysql2`), migrasi `drizzle-kit`
*   **Validasi:** zod. **Tes:** vitest (unit/integrasi), Playwright + axe (end-to-end, aksesibilitas, responsif).
*   **Node.js:** `>= 22.18` untuk pengembangan (skrip seed/tes, lihat `engines`); server produksi (`next start`) butuh
    minimal Node 20.9, disarankan Node 22 LTS.

---

## Kebijakan & Tata Kelola Aset
Sesuai dengan ketentuan proyek (BR-19):
*   Seluruh aset utama (domain, hosting, *source code*, dan kredensial) wajib terdokumentasi dan dimiliki atas nama INAPR.
*   Minimal **2 orang pengurus/pengembang** wajib memegang akses penuh ke *repository* ini untuk mengantisipasi hilangnya akses di masa depan.

---

## Menjalankan lokal dari nol (Windows + Laragon)

### 1. Prasyarat

- [Laragon](https://laragon.org) dengan MySQL 8 (bawaan: `127.0.0.1:3306`, user `root` tanpa kata sandi). Nyalakan
  lewat **Start All**.
- Node.js 22.18 atau lebih baru (`node -v`) dan npm.
- Git.

### 2. Kode dan dependensi

```
git clone <url-repo> && cd <repo>/web
git checkout feat/redesign
npm ci
```

### 3. Database

Buka **Laragon > Terminal**, jalankan `mysql -u root`, lalu:

```sql
CREATE DATABASE inapr_web CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'inapr_app'@'127.0.0.1' IDENTIFIED BY 'ganti-sandi';
GRANT ALL PRIVILEGES ON inapr_web.* TO 'inapr_app'@'127.0.0.1';
-- opsional, untuk tes MySQL (npm test) dan uji end-to-end (npm run test:e2e):
CREATE DATABASE inapr_web_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
GRANT ALL PRIVILEGES ON inapr_web_test.* TO 'inapr_app'@'127.0.0.1';
GRANT ALL PRIVILEGES ON inapr_web_e2e.* TO 'inapr_app'@'127.0.0.1';
```

Jangan memakai database `inapr` milik aplikasi lama. Rincian: `docs/DATABASE.md`.

### 4. `.env.local`

```
cp .env.example .env.local
```

Isi minimal (penjelasan setiap variabel ada di `.env.example`):

| Variabel | Isi untuk lokal |
| --- | --- |
| `DATABASE_URL` | `mysql://inapr_app:ganti-sandi@127.0.0.1:3306/inapr_web` (pakai `127.0.0.1`, bukan `localhost`) |
| `SITE_URL` | `http://localhost:3000` |
| `SESSION_SECRET` | acak >= 32 karakter: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
| `EMAIL_DRIVER` | `console` (email dicetak ke terminal `npm run dev`, termasuk kode masuk anggota) |
| `CRON_SECRET` | acak >= 16 karakter (perintah sama seperti di atas) |
| `ADMIN_AWAL_EMAIL`, `ADMIN_AWAL_PASSWORD`, `ADMIN_AWAL_NAMA` | akun superadmin pertama; sandi minimal 12 karakter |
| `DATABASE_URL_TEST` | opsional: `.../inapr_web_test` untuk tes MySQL dan uji end-to-end |

`.env.local` tidak boleh di-commit (sudah ada di `.gitignore`).

### 5. Migrasi, seed, jalankan

```
npm run db:migrate     # membuat tabel dari drizzle/*.sql
npm run db:seed        # pengaturan awal, superadmin dari ADMIN_AWAL_*, data contoh board desain
npm run dev            # http://localhost:3000
```

- Panel admin: `http://localhost:3000/admin/masuk` dengan `ADMIN_AWAL_EMAIL` / `ADMIN_AWAL_PASSWORD`. Setelah masuk,
  ganti kata sandi dan hapus `ADMIN_AWAL_PASSWORD` dari `.env.local`.
- Area anggota: `http://localhost:3000/masuk`, isi email anggota contoh (mis. dari `/admin/anggota`); kode 6 digit
  dan tautan masuk muncul di terminal `npm run dev`.
- Seed aman dijalankan ulang (data yang sudah ada tidak ditimpa). Tanpa data contoh: `npm run db:seed -- --tanpa-contoh`.
- Unggahan (foto anggota, bukti bayar) disimpan di `./storage` (atau `UPLOAD_DIR`), tidak di-commit. Di Vercel
  memakai Vercel Blob (`STORAGE_DRIVER=blob`).

## Skrip npm

| Skrip | Fungsi |
| --- | --- |
| `dev` / `build` / `start` | Next dev / build produksi / server produksi |
| `lint` / `typecheck` | ESLint / `next typegen` + `tsc --noEmit` |
| `test` / `test:watch` | vitest sekali jalan / mode pantau (tes MySQL ikut jalan bila `DATABASE_URL_TEST` diisi) |
| `test:e2e` | `next build` lalu seluruh uji Playwright (lihat di bawah) |
| `test:e2e:ulang` | uji Playwright saja, memakai hasil build terakhir |
| `db:generate` / `db:migrate` | buat migrasi dari `src/db/schema.ts` / terapkan ke DB |
| `db:seed` | isi data awal (`src/db/seed.ts`) |
| `peta:buat` | buat ulang data peta puzzle Indonesia |

## Uji end-to-end (Playwright)

```
npm run test:e2e
```

- Butuh MySQL menyala dan database uji bernama `*_e2e`: isi `E2E_DATABASE_URL` di environment atau `.env.local`, atau
  biarkan kosong dan isi `DATABASE_URL_TEST` (database `inapr_web_test` otomatis menjadi `inapr_web_e2e`). Isi
  database itu **dihapus setiap kali uji dimulai**, lalu dimigrasi dan di-seed ulang (`e2e/server.mjs`).
- Server uji: `next start` di port 3200 (ubah lewat `E2E_PORT`), email driver console, unggahan ke `e2e/.hasil/`.
  Admin uji dan rahasia dibuat acak per jalan (`e2e/.hasil/akun.json`, di-ignore git).
- Peramban: Google Chrome yang terpasang. Tanpa Chrome: `npx playwright install chromium` lalu jalankan dengan
  `PW_CHANNEL=` (kosong).
- Isi: `alur` (daftar anggota sampai terkirim, admin menyetujui, anggota masuk dengan kode, unduh kartu, daftar
  webinar, admin menandai hadir, klaim sertifikat, verifikasi), `aksesibilitas` (axe WCAG 2.2 AA di halaman publik,
  anggota, admin; desktop dan 390 px; landmark/h1/lang), `responsif` (390 dan 768 px: tanpa luapan horizontal, target
  sentuh >= 44 px, menu mobile, tabel admin), `performa` (anggaran JS halaman publik, next/image, font swap).
- Satu proyek saja: `npx playwright test --project=alur`. Laporan HTML: `npx playwright show-report e2e/.hasil/laporan`.

## Struktur folder

```
src/app/(publik)     halaman publik
src/app/(anggota)    area anggota (masuk, akun)
src/app/admin        panel admin
src/components       komponen UI
src/lib              logika server dan utilitas (env.ts)
src/db               skema, koneksi, seed Drizzle
src/emails           template email
drizzle/             migrasi hasil generate
e2e/                 uji Playwright (hasil di e2e/.hasil, tidak di-commit)
storage/             unggahan lokal (tidak di-commit)
docs/                DESIGN-SPEC.md, design/ (board), DEPLOY-DEMO.md, log/ (keputusan, handoff, sisa pekerjaan)
```

Deploy demo ke Vercel (atau server Node biasa): `docs/DEPLOY-DEMO.md`. Desain adalah sumber kebenaran: `docs/DESIGN-SPEC.md` dan
`docs/design/INDEX.md`. Aturan kerja agen: `CLAUDE.md`. Versi sebelum redesain (landing Vite + panel admin lama) ada di
branch `feat/integrasi`.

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

## 🛠️ Tech Stack
*   **App:** Next.js 16.4.6 (App Router, `cacheComponents`), React 19, TypeScript, Node.js ≥ 22.18
*   **Landing publik:** Vite + React (repo `inapr-frontend`), di-*embed* sebagai HTML statis hasil prerender
*   **Database:** MySQL 8 / MariaDB (`mysql2`, query terparameter, tanpa ORM), validasi `zod`
*   **Hosting (rencana):** Hostinger Node.js Web App + MySQL hPanel — lihat `docs/DEPLOY-HOSTINGER.md` (DRAF)

---

## 🔒 Kebijakan & Tata Kelola Aset
Sesuai dengan ketentuan proyek (BR-19):
*   Seluruh aset utama (domain, hosting, *source code*, dan kredensial) wajib terdokumentasi dan dimiliki atas nama INAPR.
*   Minimal **2 orang pengurus/pengembang** wajib memegang akses penuh ke *repository* ini untuk mengantisipasi hilangnya akses di masa depan.

---

## Arsitektur singkat

Satu app Next melayani satu domain:

```
peramban ──► next start (Node)
             ├─ /, /anggota, /kegiatan, /berita, … ──rewrite──► public/landing/*.html   (landing statis, hasil build Vite)
             │     └─ JS landing memanggil /api/public/* (same-origin); DB mati → data lokal / "belum aktif"
             ├─ /api/public/*   route handler: GET daftar/detail (cache memori 60 dtk), POST pendaftaran (rate limit, CSRF asal)
             ├─ /admin/**       panel admin (server component + server action), sesi di DB, peran superadmin/pengurus
             ├─ /api/admin/*    login/logout/me + ekspor CSV
             └─ proxy.ts        tolak cepat /admin & /api/admin tanpa cookie sesi, CSRF mutasi
                                   │
                                   ▼
                          lib/*.ts ──► MySQL/MariaDB (db/migrations)
```

- Kolom privat (email, Member ID, nomor keanggotaan lama, peserta) tidak pernah keluar lewat API publik (`lib/public-contract.ts`).
- Header keamanan dan cache: `next.config.ts`. Model ancaman & sesi: `docs/ADMIN-AUTH.md`. Audit: `docs/AUDIT-KEAMANAN.md`.

## Prasyarat

- Node.js **22.18+ atau 24** (skrip mengimpor berkas `.ts` langsung; Node 20 tidak cukup), npm 10+.
- MySQL 8 / MariaDB 10.6+ lokal (Docker, XAMPP, atau layanan) — untuk DB; build dan tes unit jalan tanpa DB.
- Chrome atau Edge terpasang (opsional) untuk tes browser headless (`e2e`, `test:e2e-admin*`, lewat CDP tanpa dependency).

## Setup lokal dari nol

```
git clone <repo> web && cd web
npm ci
cp .env.example .env.local        # isi DB_* (DB_HOST=127.0.0.1), APP_ORIGIN=http://localhost:3000 — JANGAN di-commit
npm run db:migrate                # skema (db/migrations)
npm run db:seed:dev               # data contoh palsu (*.example) — hanya lokal
npm run admin:create              # superadmin pertama (prompt tersembunyi)
npm run build                     # build landing + next build
npm start                         # http://localhost:3000, panel: /admin/login
```
Pengembangan: `npm run build:landing` sekali, lalu `npm run dev`. Catatan: `next dev` (karena `experimental.agentFeedback`)
dapat menambahkan blok ke `AGENTS.md`; jangan commit blok itu tanpa keputusan tim.

## Skrip npm

| Skrip | Fungsi | Butuh |
| --- | --- | --- |
| `dev` / `build` / `start` | Next dev / build:landing + next build / server produksi | — |
| `build:landing` | build `landing/` (`build:embed`, base `/landing/`) lalu salin ke `public/landing` | — |
| `lint` / `typecheck` | ESLint / `tsc --noEmit` | — |
| `test:unit` | 148 tes unit (validasi, kontrak, auth, admin, CSV, XSS) | — |
| `test` | `test:unit` + integrasi DB (di-skip "TIDAK DIJALANKAN" tanpa MySQL) | (MySQL) |
| `test:db` | integrasi lib terhadap DB `*_test` yang dibuat lalu dihapus | MySQL |
| `e2e` | **end-to-end lengkap**: DB uji `*_e2e_test` → migrate → seed → admin uji → build → start → rute situs, landing↔API (browser), daftar→setujui, peserta, Draft/Terbit, peran, logout. `-- --skip-build` memakai build yang ada | MySQL (bagian DB), Chrome/Edge |
| `test:api` / `test:auth` / `test:admin` | tes HTTP API publik / login & sesi / panel, terhadap server berjalan (`API_BASE`) | server (+ MySQL) |
| `test:e2e-admin` / `test:e2e-admin-content` | alur panel di browser headless | server, Chrome/Edge (+ MySQL) |
| `test:security` | audit keamanan HTTP (43 kasus) terhadap server berjalan | server |
| `perf` | p50/p95 GET publik, ukuran, jumlah query + EXPLAIN | server (+ MySQL) |
| `db:migrate` / `db:seed:dev` | migrasi (`-- --status`) / data contoh lokal | MySQL |
| `admin:create` / `admin:unlock` | buat admin, `-- --reset-password <email>` / buka kunci | MySQL |
| `import:legacy` | impor anggota lama (dry-run bawaan; `--apply` = T14) | MySQL |

## Struktur folder

```
app/                 rute Next: admin/ (panel, login), api/public/*, api/admin/*, not-found
lib/                 logika server: db.ts, entitas (members, registrations, activities, news, …), auth/, admin/, http, validasi, rate limit
proxy.ts             pemeriksaan cepat /admin & /api/admin (pengganti middleware di Next 16)
db/                  migrations/ (sumber skema), schema.sql (rujukan), seed.dev.sql (contoh palsu)
scripts/             migrasi, admin, impor, tes HTTP/browser (e2e, test-*, security-audit, perf, cdp-browser)
tests/               tes unit (node:test) + integrasi DB
landing/             SALINAN inapr-frontend (jangan diedit di sini)
public/landing/      hasil build landing (dibuat build:landing; tidak di-commit)
docs/                dokumentasi (lihat daftar di bawah); docs/log/ = log per fase R2–R9
```

## Alur sync landing

`landing/` adalah salinan `inapr-frontend`. Ubah landing di **inapr-frontend**, commit di sana, lalu dari `C:\codes\INAPR`:

```
robocopy inapr-frontend web\landing /MIR /L  /XD node_modules dist dist-ssr .git .vercel .claude /XF .env .env.local   # dry-run dulu
robocopy inapr-frontend web\landing /MIR     /XD node_modules dist dist-ssr .git .vercel .claude /XF .env .env.local
```

Lalu di `web`: `npm run build:landing` (atau `npm run build`) dan periksa `diff -rq` kosong. Variabel `VITE_*` (mis.
`VITE_SITE_URL`) dibaca saat build landing dan tertanam di HTML/JS publik — jangan berisi rahasia.

## Dokumentasi

| Berkas | Isi |
| --- | --- |
| `docs/INTEGRASI.md` | rewrite landing, cache, header |
| `docs/DATABASE.md` | skema, aturan bisnis, kolom privat |
| `docs/API.md` | endpoint publik, kode status, rate limit, IP/proxy, deviasi kontrak |
| `docs/ADMIN-AUTH.md` / `docs/ADMIN-PANEL.md` | autentikasi & sesi / peta panel dan peran |
| `docs/IMPOR-ANGGOTA-LAMA.md` | impor data anggota lama (T14) |
| `docs/AUDIT-KEAMANAN.md` | hasil audit R9 dan yang harus diuji ulang dengan MySQL |
| `docs/DEPLOY-HOSTINGER.md` | **DRAF, belum diverifikasi**: deploy Hostinger |
| `docs/LAUNCH-CHECKLIST.md` | checklist rilis + status item tertunda T1–T14 |
| `docs/RUNBOOK.md` | operasi harian: admin, backup/restore, log, rotasi password DB |

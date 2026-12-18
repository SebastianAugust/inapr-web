# Audit awal folder `web` (sebelum fondasi redesain)

Tanggal: 2026-12-17. Branch: `feat/redesign` (titik awal `e33e307`, sama dengan `feat/integrasi`).
Seluruh kode di bawah tetap utuh di branch `feat/integrasi`; dari branch ini dihapus.

## 1. Yang ada

| Bagian | Isi | Catatan |
|---|---|---|
| `package.json` | Next 16.4.6, React 19.3, mysql2, nodemailer, zod 4, server-only; dev: Tailwind 4 (`@tailwindcss/turbopack`), ESLint 9 + eslint-config-next, TypeScript 5 | 25 skrip lama (tes `node --test`, e2e CDP, migrasi SQL mentah, impor anggota lama, build landing) |
| `app/` (88 berkas) | Panel admin lama (`app/admin/(panel)/*`: akun, anggota, antrean-email, arsip-webinar, audit-log, berita, invoice, kata-sandi, kegiatan, pendaftaran, pengaturan-nomor, peserta, publikasi), login/lupa-sandi/atur-ulang, `app/api/public/*`, `app/api/admin/*`, layout root (font Geist), `globals.css` bawaan create-next-app, `not-found.tsx`, `favicon.ico` | Desain admin lama (tema terang/gelap, `admin.css`), tidak mengikuti board A1, A5, B1 sampai B11 |
| `lib/` (~50 berkas) | Akses DB dengan query SQL mentah (mysql2), auth admin (sesi DB, scrypt, reset sandi), outbox email, unggah bukti bayar, rate limit, validasi zod, kontrak data publik | Tanpa ORM; skema berbeda dari aturan produk baru (nomor anggota, masa berlaku, login anggota kode/tautan, sertifikat) |
| `proxy.ts` | Cek cookie sesi + CSRF untuk `/admin` dan `/api/admin` | Terikat ke `lib/auth` lama |
| `db/` | `migrations/001..003.sql`, `schema.sql`, `seed.dev.sql` | Diganti migrasi Drizzle |
| `scripts/` (17 berkas) | migrate, create-admin, impor anggota lama, tes HTTP, e2e via CDP, audit keamanan, perf, copy-landing, mail-flush, uploads-purge | Semua untuk arsitektur lama |
| `tests/` (11 berkas) | Tes unit `node:test` + integrasi DB | Menguji `lib/` lama |
| `landing/` (~140 berkas terlacak) | Salinan proyek Vite `inapr-frontend` (React + three.js, font Montserrat/Lato/Hind Siliguri), di-prerender lalu disajikan lewat rewrite `next.config.ts` ke `public/landing/*.html` | Desain landing lama; folder asli `../inapr-frontend` terpisah dan TIDAK disentuh |
| `public/` | SVG bawaan create-next-app (`file`, `globe`, `next`, `vercel`, `window`), `admin-theme.js`, `landing/` (hasil build, di-ignore) | Tidak dipakai desain baru |
| `next.config.ts` | Rewrite rute situs ke HTML landing, redirect URL situs lama (`*.html`), header keamanan, header admin, `cacheComponents`, `partialPrefetching`, loader Tailwind turbopack | Rewrite/landing dibuang; header keamanan dan opsi Next dipertahankan |
| Konfigurasi | `tsconfig.json` (strict, alias `@/*` ke root), `eslint.config.mjs` (core-web-vitals + typescript), `.gitignore`, `vercel.json`, `AGENTS.md` (blok aturan Next) | Dipertahankan, disesuaikan |
| Lain-lain | `README.md` (latar belakang, tim, roadmap + bagian teknis lama), `test-db.log` (log tes yang ikut ter-commit), `.env.example` (DB_*, SMTP_*, UPLOAD_*) | |
| `docs/` | Dokumentasi lama (API, DATABASE, ADMIN-*, DEPLOY, RUNBOOK, log R2 sampai R16) + `DESIGN-SPEC.md` dan `design/` (baru) | Tidak dihapus (aturan tugas). Dokumen lama hanya rujukan sejarah, tidak berlaku untuk redesain |

Tidak terlacak di akar `web`: `inapr-docs-desain.zip` (4 MB, sumber `docs/design`) dan folder kosong `inapr-docs-desain/`. Bukan kode; dibiarkan untuk diputuskan Bas.

## 2. Tidak dipakai desain baru (dihapus)

Halaman tujuan menurut `docs/design/INDEX.md` dan `docs/DESIGN-SPEC.md` bagian 4: publik (`/`, `/tentang`, `/kegiatan`, `/anggota`, `/berita`, `/publikasi`, `/kontak`, `/privasi`, 404), pendaftaran 4 langkah (`/daftar`), webinar dan sertifikat, area anggota (`/masuk`, `/akun`), admin (`/admin/*` sesuai B1 sampai B11), template email M1 sampai M3.

Tidak ada kode lama yang mengikuti desain itu, sehingga dihapus seluruhnya:
- `app/` (semua halaman, API route, CSS, favicon), `lib/`, `proxy.ts`, `db/`, `scripts/`, `tests/`, `landing/`
- `public/*` (SVG bawaan, `admin-theme.js`, `public/landing` hasil build)
- `test-db.log`, `.next/`, `tsconfig.tsbuildinfo` (artefak)
- Skrip npm lama; rewrite landing dan header khusus landing/berkas di `next.config.ts`
- Bagian teknis README lama (arsitektur landing, skrip, alur sync landing)

Dependency: tidak ada yang dicabut. `mysql2` dipakai Drizzle, `zod` untuk validasi, `nodemailer` untuk `EMAIL_DRIVER=smtp` (template email M1 sampai M3), `server-only` untuk modul server. Dependency `landing/` (vite, three, fontsource) ikut hilang bersama foldernya.

## 3. Dipertahankan

- Kerangka Next 16.4.6 + React 19.3 (versi tetap).
- `tsconfig.json` strict (alias diubah ke `@/*` -> `./src/*`).
- `eslint.config.mjs` (aturan sama, ignore landing/scripts dibuang).
- Tailwind 4 via `@tailwindcss/turbopack` (loader di `next.config.ts`).
- Header keamanan (nosniff, Referrer-Policy, X-Frame-Options, Permissions-Policy, CSP Report-Only, HSTS produksi) dan header admin (no-store, noindex).
- `cacheComponents` dan `partialPrefetching` di `next.config.ts`.
- Redirect URL situs lama (`/activities.html` dan seterusnya) karena terkait SEO domain inapr.org, bukan kode lama; tujuan `/webinar` diganti `/kegiatan`.
- `.gitignore`, `vercel.json`, `AGENTS.md`, `docs/`.

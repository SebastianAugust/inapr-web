# HANDOFF · fondasi redesain

STATUS: SELESAI (2026-12-17)

## Yang selesai
1. Audit -> `docs/log/AUDIT-AWAL.md`.
2. Kode lama dihapus: `app/`, `lib/`, `db/`, `scripts/`, `tests/`, `proxy.ts`, `landing/` (salinan inapr-frontend), `public/`, `test-db.log`, `.next/`, `tsconfig.tsbuildinfo`. Versi lama utuh di branch `feat/integrasi`.
3. `CLAUDE.md` (aturan proyek + peta proyek). `AGENTS.md` dibiarkan (ditulis ulang `next dev`).
4. Fondasi:
   - `tsconfig.json` strict, alias `@/*` -> `./src/*`.
   - Dependency: `drizzle-orm`, `mysql2`, `zod`; dev: `drizzle-kit`, `vitest`, `tsx`, `@types/node@^22`.
   - Skrip: `dev`, `build`, `start`, `lint`, `typecheck` (`next typegen && tsc --noEmit`), `test` (`vitest run`), `test:watch`, `db:generate`, `db:migrate`, `db:seed`.
   - `vitest.config.mts`, `drizzle.config.ts` (memuat `.env.local` sendiri, migrasi ke `drizzle/`).
   - `next.config.ts` dibersihkan (header keamanan, no-store untuk `/admin` dan `/akun`, redirect URL situs lama).
5. Struktur: `src/app/(publik)/page.tsx`, `src/app/(anggota)/`, `src/app/admin/`, `src/app/layout.tsx`, `src/app/globals.css` (token warna DESIGN-SPEC), `src/components/`, `src/lib/env.ts` (+ `env.test.ts`), `src/db/{schema,index,seed}.ts`, `src/emails/`, `storage/` (di-ignore kecuali `.gitkeep`).
6. `.env.example` berisi variabel yang diminta. Halaman `/` menampilkan "INAPR".
7. README bagian teknis diperbarui; `docs/log/KEPUTUSAN.md` dibuat.

## Hasil verifikasi terakhir
- `npm run lint`: lulus tanpa peringatan.
- `npm run typecheck`: lulus.
- `npm test`: 1 berkas, 5 tes lulus.
- `npm run build`: lulus, rute `/` dan `/_not-found` statis.
- `DATABASE_URL=... npx drizzle-kit generate`: konfigurasi terbaca, 0 tabel (folder `drizzle/` hasil uji dihapus).
- `db:migrate` dan `db:seed` belum dijalankan terhadap DB (belum ada tabel; `.env.local` lama belum berisi `DATABASE_URL`).

## Belum / langkah berikutnya
1. Isi `.env.local` dengan variabel baru dari `.env.example` (`.env.local` lama masih memakai `DB_*`).
2. Tugas basis data: tabel di `src/db/schema.ts` sesuai DESIGN-SPEC bagian 3, lalu `npm run db:generate` dan `npm run db:migrate`; seed admin awal di `src/db/seed.ts`.
3. Halaman: mulai dari font (Space Grotesk, IBM Plex Mono) di `src/app/layout.tsx`, lalu Beranda (P3/E1).
4. `inapr-docs-desain.zip` dan folder kosong `inapr-docs-desain/` di akar: putuskan di-ignore atau dihapus.

## Lingkungan
Tidak ada proses/port yang dibiarkan jalan. Tidak ada DB uji dibuat. `.next/` berisi hasil build terakhir.

## Aturan keras
Lihat `CLAUDE.md` (tanpa git commit/add/stash/reset, hanya folder `web`, Bahasa Indonesia, desain sumber kebenaran).

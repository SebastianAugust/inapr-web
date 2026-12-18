# HANDOFF · halaman publik

STATUS: SELESAI (2026-12-17)

Prompt: halaman publik yang membaca DB (P3, E1, G1 sampai G9), direktori aman, kontak (zod + honeypot + batas laju),
metadata SEO, sitemap.xml, robots.txt, next/image. Selesai bila mirip screenshot di 1440, konsol bersih, build lulus.

## Yang selesai
1. Skema: migrasi `drizzle/0001_konten_publik.sql` (kegiatan.biaya/pembicara/pendaftaran_ditutup, berita.penulis,
   pesan_kontak.ip_hash + indeks); seed contoh `src/db/contoh.ts`.
2. Pustaka `src/lib/publik/` (format, isi, tautan, kegiatan, kontak, parameter, direktori, konten, label, data) + tes
   `publik.test.ts`. `src/lib/env.ts`: `getUploadDir`, `getSiteUrl`, `getRahasiaSesi`.
3. Komponen `src/components/publik/` (index, beranda, berita, salin-tautan, segera), `PetaSiluet` (peta),
   Pagination `gaya="bergaris"`.
4. Halaman `src/app/(publik)/`: `/`, `/tentang`, `/kegiatan`, `/kegiatan/[slug]`, `/anggota`, `/berita`, `/berita/[slug]`,
   `/publikasi`, `/kontak` (+ `actions.ts`, `form-kontak.tsx`), `/privasi`. Rute `src/app/media/[...jalur]`.
5. `src/app/sitemap.ts`, `src/app/robots.ts`, `metadataBase` + Open Graph di `src/app/layout.tsx`, `src/app/icon.svg`.
6. SEMENTARA: `/daftar` dan `/kegiatan/[slug]/daftar` berisi halaman "Formulir pendaftaran sedang disiapkan" (noindex,
   `src/components/publik/segera.tsx`) agar tautan Daftar tidak 404. Ganti pada tugas formulir pendaftaran (N1-N4, N7, N8),
   lalu hapus `segera.tsx`.
7. Keputusan: `docs/log/KEPUTUSAN.md` bagian "2026-12-17 · Halaman publik (tugas 4)". Kontras baru di `kontras.test.ts`.

## Hasil verifikasi terakhir
- `npm run lint`: bersih. `npm run typecheck`: lulus. `npm test` (dengan DATABASE_URL_TEST): 6 berkas, 92 tes lulus.
- `npm run build` TANPA DATABASE_URL: lulus (halaman ◐ partial prerender, sitemap dan media ƒ dinamis).
- `next start`: semua halaman 200, konsol bersih (termasuk /daftar dan slug yang tidak ada -> isi 404 + noindex).
  Path traversal `/media/publik/../../.env.local` -> 404. Direktori tidak memuat email/telepon/nomor anggota.
- Formulir kontak diuji di peramban: kosong -> galat per field; benar -> tersimpan (email huruf kecil, ip_hash 64 hex);
  honeypot -> "terkirim" tanpa disimpan; pesan ke-4 dalam 10 menit -> ditolak. Baris uji sudah dihapus.
- E1 (tanpa acara mendatang) diuji dengan menyembunyikan sementara kegiatan mendatang lalu dipulihkan.

## Cara menjalankan
`npm run db:migrate && npm run db:seed` (butuh DATABASE_URL), lalu `npm run dev`. Set `SITE_URL` SEBELUM `npm run build`
(robots.txt dan metadataBase dibentuk saat build; tanpa SITE_URL memakai http://localhost:3000).
Bila Turbopack dev menyajikan modul basi setelah menambah ekspor ("Element type is invalid" / "x is not a function"),
hentikan proses node di port dev lalu mulai ulang.

## Kondisi lingkungan
Tidak ada server yang tersisa dari sesi ini (port 3100 dan 3101 bebas). DB `inapr_web` berisi seed contoh.

## Belum / di luar tugas ini
- Formulir pendaftaran anggota dan webinar (mengganti halaman sementara di butir 6).
- Logo resmi (ganti `src/app/icon.svg` dan teks "INAPR" di navigasi).
- Teks final privasi, kontak, pengurus (masih placeholder [..] sesuai desain).

## Aturan keras
Lihat CLAUDE.md (tanpa git add/commit, hanya folder web, teks Indonesia, tanpa emoji, placeholder [..] dibiarkan).

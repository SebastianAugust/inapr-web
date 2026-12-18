# HANDOFF · halaman admin bagian 2 (B6, B7, B8, B4, B11, B10)

STATUS: SELESAI (2026-12-18)

Prompt: `/admin/kegiatan` (B6) CRUD + slug unik otomatis; `/admin/berita` (B7) CRUD, markdown sederhana + pratinjau,
sampul 5 MB gambar saja (magic bytes); `/admin/publikasi` (B8) CRUD; `/admin/pengaturan` (B4, superadmin);
`/admin/pengguna` (B11, superadmin) undang/ubah peran/nonaktifkan dengan aturan diri sendiri + superadmin terakhir;
`/admin/audit-log` (B10) hanya baca dengan filter + pagination. Semua aksi diaudit. Pengaturan langsung dipakai persetujuan.

## Selesai (semua langkah)
1. Logika murni + tes `src/lib/admin/aturan-2.test.ts`: `src/lib/publik/isi.ts` (markdown), `src/components/publik/teks-kaya.tsx`
   (dipakai /berita/[slug], /kegiatan/[slug]), `src/lib/admin/{konten-aturan,pengaturan-aturan,pengguna-aturan,audit-tampil}.ts`.
2. Server: `src/lib/berkas-publik.ts`, folder privat `ttd` (`berkas-privat.ts`), `src/lib/admin/{unggah-admin,konten,
   data-konten,pengaturan,pengguna,data-audit,form-server}.ts`, email `emailUndanganPengurus` (`src/emails/auth.ts`),
   aksi audit baru (`src/lib/audit.ts`), kunci `penandatangan_ttd` (`src/lib/pengaturan.ts`).
3. Halaman + aksi: `src/app/admin/(panel)/{kegiatan,berita,publikasi,pengaturan,pengguna,audit-log}/`
   (page.tsx, actions.ts, form-*.tsx, berita/editor-isi.tsx); komponen `src/components/admin/{formulir,konten}.tsx`,
   `TabelKartu` prop `rapat`, pil nada `abu` (`src/components/ui/pil.tsx`).
4. Tes MySQL: `src/lib/admin/admin-2.test.ts` (7 tes) + "perubahan pengaturan langsung dipakai persetujuan" di
   `src/lib/admin/keputusan.test.ts`.
5. Perbaikan bug hitungan pendaftar (subkueri Drizzle) di `src/lib/admin/data-konten.ts` dan `src/lib/publik/data.ts`.
6. Keputusan dicatat di `docs/log/KEPUTUSAN.md` bagian "Halaman admin bagian 2".

## Hasil terakhir
- `npm run lint` bersih; `npm run typecheck` lulus; `npm test` 187 lulus (15 berkas; tes MySQL butuh DATABASE_URL_TEST
  dan server MySQL menyala); `env -u DATABASE_URL npm run build` lulus.
- E2E dev (CDP, 39 cek) lulus: CRUD tiga konten, slug -2, magic bytes, terjadwal tidak tampil publik, B4 -> anggota
  baru berlaku 24 bulan, undang/kirim ulang/tautan lama mati/buat sandi/masuk, diri sendiri terkunci, 404 untuk pengurus
  di B4/B11, filter B10. 390px tanpa geser samping di keenam halaman. Tangkapan layar dibandingkan dengan board.

## Cara tes manual
`npm run dev`, masuk sebagai superadmin, buka keenam menu. Ubah "Lama masa berlaku" di Pengaturan lalu setujui satu
pendaftar: `berlaku_sampai` mengikuti nilai baru. Undang pengurus: tautan muncul di log server (EMAIL_DRIVER=console).

## Kondisi lingkungan
Server dev dihentikan, port 3100 bebas. MySQL Laragon sempat dinyalakan agen untuk tes lalu dimatikan lagi
(sebelumnya mati). Data uji e2e dihapus; pengaturan, jumlah baris, dan storage DB dev kembali seperti sebelum uji.

## Aturan keras
CLAUDE.md: tanpa git add/commit, hanya folder web, teks Indonesia tanpa emoji, placeholder [..] dibiarkan.

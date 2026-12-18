# HANDOFF · pendaftaran anggota

STATUS: SELESAI (2026-12-17)

Prompt: alur 4 langkah `/daftar` (N7, N1, N2, N8) + `/daftar/terkirim` (N3). Draf di sessionStorage (tanpa berkas),
zod sama klien/server, kompresi gambar di peramban (sisi maks 1600px, ~1 MB), server cek magic bytes + nama acak +
UPLOAD_DIR di luar public, route berkas khusus admin, transaksi anggota+pembayaran `menunggu`, biaya dari pengaturan,
email terdaftar ditolak tanpa bocor, `kirimEmail` driver console di `src/lib/email.ts`, batas laju + honeypot.

## Yang selesai (path)
- Logika murni: `src/lib/pendaftaran/skema.ts` (zod, magic bytes, periksaBerkas, batasUnggahEfektif), `draf.ts`
  (sessionStorage), `teks.ts` (sapaan, email diterima), `src/lib/kompresi.ts`, `src/lib/batas-laju.ts`.
  Tes: `src/lib/pendaftaran/pendaftaran.test.ts`, `src/lib/kompresi.test.ts`.
- Klien: `src/lib/kompresi-peramban.ts` (kanvas), `src/app/(publik)/daftar/form-daftar.tsx`,
  `src/app/(publik)/daftar/terkirim/sapaan.tsx`. `UnggahBerkas` + prop `berkas` dan `prosesBerkas`.
- Server: `src/app/(publik)/daftar/actions.ts`, `src/lib/pendaftaran/data.ts`, `src/lib/berkas-privat.ts`,
  `src/lib/email.ts`, `src/lib/ip.ts` (kontak ikut memakainya), `src/lib/auth/sesi-admin.ts`,
  `src/app/admin/berkas/[...jalur]/route.ts`, `getEmailConfig` di `src/lib/env.ts`.
- Halaman: `src/app/(publik)/daftar/page.tsx`, `src/app/(publik)/daftar/terkirim/page.tsx`. `/daftar` di sitemap.
- `next.config.ts`: `experimental.serverActions.bodySizeLimit = "11mb"`.
- Keputusan: `docs/log/KEPUTUSAN.md` bagian "Pendaftaran anggota (tugas 5)".

## Hasil verifikasi terakhir
- `npm run lint` bersih, `npm run typecheck` lulus, `npm test` 8 berkas / 114 tes lulus, `npm run build` lulus tanpa DB.
- E2E di peramban (dev dan `next start`): galat per field, draf bertahan setelah muat ulang, foto 10,6 MB -> 826 KB,
  langkah 4 tanpa persetujuan ditolak, kirim -> /daftar/terkirim dengan sapaan + email, baris anggota + pembayaran
  `menunggu` (Rp100.000 dari pengaturan), berkas acak di storage/foto dan storage/bukti, email console tercetak.
  Email duplikat -> kembali ke langkah 1 dengan pesan umum; teks berekstensi .jpg -> ditolak server (magic bytes),
  tanpa berkas yatim. Route admin: 401 tanpa sesi, 200 dengan sesi admin, 404 traversal. Konsol production bersih.
- Data uji, berkas uji, dan admin uji sudah dihapus.

## Cara menjalankan
`npm run dev` (butuh DATABASE_URL). Di produksi `SESSION_SECRET` wajib (hash IP batas laju). Skrip uji e2e ada di
scratchpad sesi ini (tidak di repo); uji manual lihat laporan akhir.

## Untuk tugas berikutnya
- Login admin (A1) harus membuat cookie `inapr_admin` + baris `sesi` berisi SHA-256 token (`src/lib/auth/sesi-admin.ts`).
- Layanan email (Prompt 5): isi `DRIVER.smtp` di `src/lib/email.ts` dan ganti teks di `src/lib/pendaftaran/teks.ts`
  dengan template.
- B2 Periksa pendaftaran menampilkan berkas lewat `/admin/berkas/<foto_path|bukti_path>`.
- `/kegiatan/[slug]/daftar` masih halaman sementara (N4).

## Kondisi lingkungan
Tidak ada server tersisa (port 3100/3101 bebas). `storage/foto` dan `storage/bukti` kosong.

## Aturan keras
Lihat CLAUDE.md (tanpa git add/commit, hanya folder web, teks Indonesia, tanpa emoji, placeholder [..] dibiarkan).

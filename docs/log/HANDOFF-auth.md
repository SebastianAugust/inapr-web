# HANDOFF · autentikasi dan keamanan dasar

STATUS: SELESAI (2026-12-17)

Prompt: email (console + smtp/nodemailer), masuk anggota H1 (kode 6 digit + tautan, hash, 10 menit, sekali pakai,
maks 5 salah, batas laju email+IP, jawaban seragam, hanya disetujui), masuk admin A1 (bcryptjs, kunci + penundaan),
lupa sandi A5, sesi DB (httpOnly/Secure/Lax, rotasi, cabut saat keluar), wajibAdmin/wajibSuperadmin/wajibAnggota +
proxy Next 16, catatAudit, header keamanan, tes.

## Yang selesai (path)
- Skema: `kode_masuk.anggota_id` boleh NULL, tabel `percobaan_masuk`. Migrasi `drizzle/0002_auth.sql` (sudah
  diterapkan ke inapr_web dan inapr_web_test).
- Logika: `src/lib/auth/aturan.ts` (angka + fungsi murni), `token.ts`, `sesi.ts`, `penjaga.ts`, `masuk-anggota.ts`,
  `masuk-admin.ts`; `src/lib/audit.ts`; `src/lib/email.ts` (driver smtp); `getSmtpConfig` di `src/lib/env.ts`;
  template `src/emails/auth.ts`. `src/lib/auth/sesi-admin.ts` dihapus (route berkas memakai `penjaga.ts`).
- Anggota: `src/app/(anggota)/masuk/{page,form-masuk,actions}.tsx`, `masuk/tautan/route.ts`, `(anggota)/akun/page.tsx`
  (kepala H2 saja), `src/components/ui/kotak-kode.tsx`.
- Admin: `src/app/admin/actions.ts`, `admin/(masuk)/{layout,bagian}.tsx`, `masuk/*`, `lupa-kata-sandi/*`,
  `admin/(panel)/panel.tsx` (PanelAdmin, KepalaAdmin, halamanSegera), ringkasan, pengaturan + pengguna (superadmin),
  halaman sementara menu lain. `AdminShell` + prop `aksiKeluar`.
- `src/proxy.ts`; CSP ditegakkan di `next.config.ts`. Tes: `src/lib/auth/auth.test.ts`, `penjaga.test.ts`.
- Keputusan: `docs/log/KEPUTUSAN.md` bagian "Autentikasi dan keamanan dasar (tugas 6)".

## Hasil verifikasi terakhir
- `npm run lint` bersih, `npm run typecheck` lulus, `npm test` 10 berkas / 139 tes lulus, `npm run build` lulus.
- E2E (dev dan `next start`) 44/44 lulus, konsol production bersih: kode salah -> "Sisa percobaan: 4", kode benar ->
  /akun; tautan masuk di peramban lain; tautan kedua kali dan tautan lama ditolak; email asing dan pendaftar
  `menunggu` -> tampilan sama, tanpa email, hangus setelah 5; admin salah/benar/keluar; cookie lama setelah keluar
  ditolak; admin biasa -> Pengaturan/Pengguna "tidak ditemukan"; kunci setelah 5 salah (juga email asing);
  lupa sandi -> sandi baru -> masuk; header CSP/nosniff/Referrer-Policy/HSTS.
- Data uji, admin uji, dan sesi uji sudah dihapus (tabel auth kembali kosong).

## Cara menjalankan
Buat admin awal: isi `ADMIN_AWAL_EMAIL`, `ADMIN_AWAL_PASSWORD` (min 12) di `.env.local`, lalu `npm run db:seed`.
`npm run dev`, buka `/admin/masuk`. Anggota contoh (seed contoh): `anindya@kampus.ac.id` di `/masuk`; kode dan tautan
tercetak di terminal (`[email:console]`). Produksi: `SESSION_SECRET` wajib, `SITE_URL` untuk tautan di email.

## Untuk tugas berikutnya
- Setiap halaman/aksi admin baru: bungkus dengan `PanelAdmin` (atau panggil `wajibAdmin`/`wajibSuperadmin` sendiri
  di aksi) dan catat `catatAudit` dengan nama dari `AKSI_AUDIT` (pengaturan.ubah, pendaftaran.setujui/tolak,
  pengguna.ubah). Ganti halaman `halamanSegera` saat halamannya dibuat.
- Area anggota H2 (kartu, sertifikat, profil) di `/akun` memakai `wajibAnggota()`.
- Template email lengkap M1-M3 menggantikan `src/emails/auth.ts` dan `src/lib/pendaftaran/teks.ts`.

## Kondisi lingkungan
Tidak ada server tersisa (port 3100/3101 bebas). DB dev tanpa admin (seed admin awal belum dijalankan di DB dev).

## Aturan keras
Lihat CLAUDE.md (tanpa git add/commit, hanya folder web, teks Indonesia, tanpa emoji, placeholder [..] dibiarkan).

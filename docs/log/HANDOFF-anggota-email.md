# HANDOFF · area anggota, perpanjangan, template email, pengingat otomatis

STATUS: SELESAI (2026-12-18)

Prompt (ringkas): H2 `/akun` (status, nomor, berlaku sampai, unduh kartu, daftar sertifikat, Perpanjang bila segera
berakhir/kedaluwarsa; hanya data milik sendiri); H4 `/akun/perpanjang` (langkah 1 ringkasan + biaya dari pengaturan,
langkah 2 unggah bukti dengan aturan N2; buat pembayaran jenis perpanjang status menunggu); template email HTML tabel +
CSS inline + teks biasa (M1 sambutan + kartu terlampir, penolakan, M2 konfirmasi webinar, pengingat "berakhir [N] hari
lagi", M3 sertifikat), tanggal Indonesia WIB, ganti email sementara; `POST /api/cron/pengingat` (Bearer CRON_SECRET,
H-30 dan H-7 dari pengaturan, idempoten via pengingat_terkirim, perbarui status), dokumentasi `docs/DEPLOY-DEMO.md`,
tanpa penjadwal di aplikasi; tes pemilihan penerima + idempotensi. Selesai kalau anggota contoh lihat status, unduh
kartu, mulai perpanjang, admin terima, tanggal bertambah; route pengingat dua kali tidak kirim ganda; build lulus.

## Rencana (urut)
1. Baca DESIGN-SPEC, INDEX, board H2/H4/M1/M2/M3; kode yang ada (akun, emails, pembayaran, pengaturan, cron env).
2. Template email (dasar tabel + inline) dan ganti pemanggil lama.
3. H2 `/akun`; H4 `/akun/perpanjang` + aksi.
4. Cron pengingat + logika murni + tes MySQL; DEPLOY-DEMO.md.
5. lint, typecheck, test, build; e2e dev; KEPUTUSAN; SELESAI.

## Sudah selesai
- Langkah 1 (baca board/spek/kode).
- Langkah 2 email: `src/emails/dasar.ts` (tabel + CSS inline, `dokumen()`, kotak, tombol bulletproof, pil lampiran,
  daftar bernomor, teks biasa + kaki); `auth.ts`, `keanggotaan.ts` (pendaftaran diterima, sambutan+lampiran,
  penolakan, pengingat, perpanjangan diterima/ditolak), `kegiatan.ts` ditulis ulang. `emailPendaftaranDiterima`
  dipindah dari `lib/pendaftaran/teks.ts` (tambah `periodeBiaya`). Surat sambutan PDF `src/lib/pdf/surat.ts`
  (+ `paragrafPdf` di pdf/dasar). `src/lib/anggota/{dokumen,kirim}.ts`: kirimEmailSambutan (kartu+surat
  terlampir), kirimEmailPerpanjanganDiterima/Ditolak; dipakai B2, B5, B9 (`tolakPembayaran` kini mengembalikan
  anggotaId; B9 menampilkan email gagal). tsc bersih.
- Langkah 3: H2 `src/app/(anggota)/akun/{page,actions,form-profil}.tsx` (+ rute `akun/surat`, `akun/foto`),
  `src/components/anggota` (PratinjauKartu), H4 `akun/perpanjang/{page,actions,form-perpanjang}`; layanan
  `src/lib/anggota/{aturan,layanan}.ts`; `lib/pendaftaran/berkas-form.ts` (bacaBerkasForm, dipakai N2 dan H4).
- Langkah 4 (sebagian): `src/lib/anggota/pengingat.ts` (klaim INSERT unik lalu kirim; gagal = hapus klaim),
  `src/app/api/cron/pengingat/route.ts` (Bearer CRON_SECRET, `getCronSecret()` di env.ts), audit
  `anggota.pengingat` (Sistem). Selesai juga: docs/DEPLOY-DEMO.md; tes `src/lib/anggota/{aturan,anggota}.test.ts`, `src/emails/email.test.ts` (lulus).
- Selesai: lint bersih, typecheck lulus, 266 tes lulus (termasuk MySQL), build exit 0, e2e 32 cek lulus
  (skrip scratchpad `tools/anggota.mjs`; jalankan dengan dev 3100 yang diberi CRON_SECRET + DATABASE_URL lewat env).
  KEPUTUSAN bagian "tugas 10" ditulis. DB dev kembali ke snapshot; dev server dan MySQL dihentikan.
- Catatan e2e: batas kode masuk 3 per email per 15 menit; menjalankan skrip berulang perlu restart dev atau tunggu.
- CRON_SECRET TIDAK ada di .env.local; untuk e2e berikan lewat env shell saat `next dev`.

## Kondisi lingkungan
MySQL Laragon mati bawaan; nyalakan `C:/laragon/bin/mysql/mysql-8.4.3-winx64/bin/mysqld.exe
--defaults-file=C:/laragon/bin/mysql/mysql-8.4.3-winx64/my.ini`, matikan `mysqladmin -u root shutdown`.

## Aturan keras
CLAUDE.md: tanpa git add/commit, hanya folder web, teks Indonesia tanpa emoji, placeholder [..] dibiarkan.

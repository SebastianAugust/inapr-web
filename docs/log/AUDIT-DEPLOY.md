# Audit kesiapan deploy serverless (Vercel), 2026-12-18

Lingkup: seluruh `src/` (kode yang terlacak git), `next.config.ts`, skrip `package.json`. Ditulis sebelum perubahan
tugas 12; kolom "Tindakan" menyebut apa yang dikerjakan di tugas itu.

## 1. Filesystem

| Lokasi | Pemakaian | Masalah di Vercel | Tindakan |
| --- | --- | --- | --- |
| `src/lib/berkas-privat.ts` | tulis/baca/hapus/stat `UPLOAD_DIR/{foto,bukti,ttd}` (foto anggota, bukti bayar, tanda tangan) | tidak ada disk permanen; tulisan hilang | dialihkan ke `src/lib/storage` |
| `src/lib/berkas-publik.ts` | tulis/hapus/stat `UPLOAD_DIR/publik/{kegiatan,berita,publikasi}` | sama | dialihkan ke `src/lib/storage` |
| `src/app/media/[...jalur]/route.ts` | `stat` + `readFile` berkas publik lalu dikirim | sama | membaca lewat `src/lib/storage` (dialirkan) |
| Pemanggil tidak langsung: `daftar/actions.ts`, `akun/perpanjang/actions.ts`, `lib/admin/konten.ts`, `lib/admin/pengaturan.ts`, `lib/admin/data.ts`, `lib/admin/data-konten.ts`, `lib/sertifikat/layanan.ts`, `akun/foto/route.ts`, `admin/berkas/[...jalur]/route.ts` | lewat dua modul di atas | ikut | tidak berubah (modul lama menjadi pembungkus) |
| `src/lib/pdf/dasar.ts` | `readFile(process.cwd()/src/assets/fonts/*.ttf)` (3 TTF, total ~360 KB), cache per instance | berkas harus ikut bundel fungsi | sudah terlacak (`outputFileTracingIncludes` + nft); diverifikasi di `.next/server/**/*.nft.json` |
| `src/lib/env.ts` `getUploadDir()` | path dasar unggahan | hanya untuk driver lokal | dipakai driver `lokal` saja |
| Berkas sementara (`os.tmpdir`, `mkdtemp`) | tidak ada | - | - |
| Skrip `db:seed`, `peta:buat`, `e2e/server.mjs` | seed tidak menulis berkas (data contoh memakai placeholder `[Berkas PDF]`); `peta:buat` menulis kode sumber (pengembangan saja); e2e menulis `e2e/.hasil` | tidak dijalankan di Vercel | - |

## 2. Status di memori proses

| Lokasi | Isi | Masalah serverless | Tindakan |
| --- | --- | --- | --- |
| `src/lib/batas-laju.ts` (`pembatas()` di `globalThis`) | jendela geser per kunci, dipakai 15 titik: masuk anggota (IP, email, kode, tautan), daftar anggota, daftar webinar (+ kirim ulang), klaim sertifikat (IP, email, kirim ulang), perpanjang, admin masuk/reset/sandi | tiap instance punya hitungan sendiri; batas bisa dilampaui N kali lipat dan hilang saat instance dingin | dipindah ke tabel `batas_laju` (migrasi), pembersihan baris kedaluwarsa di jalur yang sama |
| `percobaan_masuk` (kunci akun admin), `kode_masuk.percobaan` (salah kode anggota) | sudah di database | - | tidak berubah |
| `src/db/index.ts` pool di `globalThis` | satu pool per proses, `connectionLimit` 10 | 10 x banyak instance dapat menghabiskan batas koneksi DB online | `DB_POOL_MAX` (bawaan 3), `DATABASE_SSL`, tetap satu pool per instance |
| `src/lib/pdf/dasar.ts` cache font | bytes font | aman (hanya cache baca, dibangun ulang per instance) | - |
| `src/lib/email.ts` transporter SMTP | objek koneksi | aman | - |
| `src/lib/env.ts` cache env, `masuk-admin.ts` hash tiruan | nilai turunan | aman | - |
| `"use cache"` / `unstable_cache` | tidak dipakai | - | - |

## 3. Batas platform lain

- **Body 4,5 MB**: unggahan dikirim lewat server action (multipart). Pendaftaran mengirim foto + bukti dalam SATU
  permintaan (sekarang masing-masing maks 5 MB, `bodySizeLimit` 11 MB). Perlu batas per berkas 4 MB DAN batas total
  per kiriman untuk pendaftaran. Formulir lain (perpanjang, kegiatan, berita, publikasi, tanda tangan) satu berkas.
- **Cron**: `/api/cron/pengingat` hanya POST; Vercel Cron memanggil GET dengan `Authorization: Bearer CRON_SECRET`.
- **`after()`** (email setelah respons): didukung Vercel (waitUntil); durasi tetap dibatasi `maxDuration` fungsi.
- **PDF**: dibuat di route `/akun/kartu`, `/akun/surat`, `/akun/sertifikat/[kode]`, `/sertifikat/unduh`, dan di
  server action persetujuan admin (lampiran email). Belum ada `maxDuration`.
- **IP klien**: `X-Forwarded-For` entri pertama; di Vercel header ini diisi platform (dapat dipercaya).
- **Cookie sesi**: `httpOnly`, `SameSite=Lax`, `Secure` bila `NODE_ENV=production` (Vercel selalu production).
- **Migrasi**: tidak ada yang berjalan saat build (`build` = `next build` saja).

## 4. Hasil tindak lanjut (tugas 12, 2026-12-18)

- Semua baris "Tindakan" di atas dikerjakan. Penyimpanan: `src/lib/storage/` (`lokal`, `blob`); tidak ada lagi
  `fs` di luar driver lokal dan pembaca font PDF.
- Pembatas laju: tabel `batas_laju` (`drizzle/0004_batas_laju.sql`), 15 titik memakai `await`.
- Batas body: 4 MB per berkas + 4,3 MB total pendaftaran saat `blob`; `bodySizeLimit` 4,5 MB saat build dengan blob.
- Cron: GET dan POST, `vercel.json`. `maxDuration` 30 di 4 route PDF dan 6 halaman ber-action PDF, 60 di cron.
- Font: `.nft.json` semua route/halaman PDF memuat 3 TTF (diperiksa setelah `next build`).
- Bukti `next start` (lokal, 2026-12-18): tanpa env wajib server gagal mulai dengan daftar NAMA variabel; dengan
  `STORAGE_DRIVER=blob` + token palsu kartu, surat, dan sertifikat tetap jadi PDF (tanpa folder storage), pendaftaran
  menampilkan pesan ramah, token tidak tercetak di log.

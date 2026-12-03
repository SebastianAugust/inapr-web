# R10 — Verifikasi DB lokal (test:db + e2e) — 2026-12-03

Lingkungan: Laragon MySQL 8.4.3, 127.0.0.1:3306, DB `inapr`, user aplikasi dari `.env.local` (kredensial tidak dicetak/dicatat). Node 26, Windows.

## 1. Pembersihan
- Proses node.exe: tidak ada sisa `db.integration.test`, `scripts/e2e.mjs`, `next start/dev`, atau `next-server` (hanya node milik Adobe, tidak disentuh).
- Port 3000: bebas.
- `SHOW FULL PROCESSLIST`: hanya koneksi pemeriksa sendiri. Koneksi idle/lock milik user aplikasi yang di-KILL: **0**.

## 2. Penyebab test:db gagal + menggantung
- Galat sebenarnya: `ER_DBACCESS_DENIED_ERROR`, artinya user aplikasi ditolak saat mengakses database `inapr_test`. `SHOW GRANTS` (read-only) hanya memuat `ALL PRIVILEGES ON inapr.*`. Tes membuat lalu menghapus DB terpisah `inapr_test` (desain R3), jadi butuh hak CREATE/DROP atas DB itu.
- Galat tidak tampil dan proses menggantung karena hook `before` membuka koneksi admin, lalu `DROP/CREATE` melempar sebelum `admin.end()`. Soket MySQL tetap terbuka, sehingga event loop tidak pernah kosong. Akibatnya runner membatalkan 12 tes ("did not finish before its parent"), mencetak "Promise resolution is still pending…", lalu menunggu tanpa akhir. Hook `after` juga gagal dengan cara yang sama.
- e2e macet karena pola yang sama di `prepareDb()` (koneksi `root` bocor saat DROP/CREATE `inapr_e2e_test` ditolak). Hasil e2e baru dicetak di akhir dan tidak ada batas waktu total, sehingga terlihat diam.

## 3. Perubahan (minimal; semantik tes tidak berubah)
- `tests/db.integration.test.ts`: helper `withConn()` (koneksi selalu ditutup di `finally`) dan `setupError()`. Galat persiapan kini mencetak kode MySQL + petunjuk GRANT. `after` tidak lagi melempar (galat dilaporkan) dan pool selalu ditutup.
- `scripts/migrate.mjs` `connect()`: koneksi di-`destroy()` bila `SET time_zone` gagal.
- `package.json` `test:db`: `--test-timeout=120000 --test-force-exit`.
- `scripts/e2e.mjs`:
  - Progres langsung per langkah dan per hasil.
  - Batas waktu build (`E2E_BUILD_TIMEOUT_MS`, 10 mnt) dan total (`E2E_TIMEOUT_MS`, 14 mnt). Bila batas total tercapai: cetak hasil, matikan server/browser, keluar dengan kode 2.
  - `next start` dimatikan beserta anaknya (`taskkill /T /F` di Windows), juga saat gagal.
  - Koneksi `root` selalu ditutup. Bila DB uji gagal disiapkan, langkah itu dicatat FAIL dengan kode yang jelas, langkah DB berikutnya TIDAK DIJALANKAN, dan (a)/(b) tetap jalan.
  - Server e2e kini SELALU memakai DB uji (`DB_NAME=inapr_e2e_test`), tidak pernah DB utama.
  - Keluar paksa 3 dtk setelah ringkasan bila masih ada handle terbuka.
- `scripts/cdp-browser.mjs`: batas waktu 20 dtk per perintah CDP; `kill()` untuk pengaman; proses browser dimatikan bila masih hidup setelah close.

## 4. Hasil
- `npm run test:db`: 12 tes DIBATALKAN, exit 1, selesai sendiri dalam < 1 dtk (sebelumnya menggantung). Galat jelas: akses ke `inapr_test` ditolak. **Belum lulus; butuh GRANT (lihat §5).**
- `npm run e2e`: selesai sendiri dalam ±25 dtk. LULUS 36, GAGAL 1, TIDAK DIJALANKAN 24.
  - 0 DB uji: GAGAL (ER_DBACCESS_DENIED_ERROR pada `inapr_e2e_test`); migrate/seed/admin uji TIDAK DIJALANKAN.
  - 1 build + start: LULUS 2/2.
  - (a) rute situs: LULUS 21/21 (12 rute, 7 redirect 301, robots.txt, 404 kustom).
  - (b) landing + API: LULUS 12 (5 API → 503 JSON, 7 halaman memanggil API + fallback di Chrome headless); 7 "tampil data DB" TIDAK DIJALANKAN.
  - (c) daftar → setujui, (d) kegiatan → peserta, (e) berita Draft/Terbit, (f) peran/logout/sesi: semua TIDAK DIJALANKAN (14).
  - log server tanpa data uji: LULUS.
- `npm run lint`: lulus. `npm run typecheck`: lulus. `npm run test:unit`: 148/148. `npm run build`: lulus.
- Sesudahnya: tidak ada proses node/next/browser sisa; port 3000 dan 3190 bebas; tidak ada koneksi MySQL sisa.

## 5. Keputusan (tanpa bertanya)
- TIDAK memberi GRANT dan tidak memakai akun root. Itu mengubah hak user di server MySQL (di luar DB `inapr`), padahal aturan tugas melarang mengubah pengaturan server.
- TIDAK mengarahkan tes ke `inapr`, karena tes men-DROP database-nya sendiri. Akibatnya 12 tes test:db dan alur DB e2e belum bisa lulus. Itu bukan bug kode, melainkan hak akses.
- Langkah manusia (sebagai root, sekali):
  ```sql
  GRANT ALL PRIVILEGES ON `inapr_test`.*     TO 'inapr_app'@'127.0.0.1';
  GRANT ALL PRIVILEGES ON `inapr_e2e_test`.* TO 'inapr_app'@'127.0.0.1';
  ```
  Lalu jalankan `npm run test:db` dan `npm run e2e`.
- Catatan: `.env.local` memuat `APP_ORIGIN` dua kali (hanya nama variabel diperiksa; isi tidak dibaca). Nilai terakhir yang berlaku tergantung pemuat; sebaiknya sisakan satu.

## 6. Lanjutan — dua kegagalan e2e terakhir (A: /anggota, B: tombol Keluar)

Keadaan awal (setelah GRANT oleh manusia): test:db 12/12; e2e LULUS 52, GAGAL 2.

### A — anggota baru tidak tampil di /anggota → CACAT APLIKASI (header cache)
- Diperiksa:
  - (ii) persetujuan memanggil `updateTag('public:members')`, tag yang sama dengan `cacheTag` di `lib/public-data.ts`; GET API langsung memuat anggota baru, jadi cache server benar.
  - (iii) `ORDER BY nama`, LIMIT 2000, paginasi landing 25 baris; seed hanya beberapa anggota, jadi tidak ada yang menyembunyikan.
  - (iv) tes menunggu 10 dtk dan halaman memanggil API, jadi tes benar.
- Bukti (diagnosis CDP `Network.responseReceived`): permintaan `/api/public/members` pertama di halaman `/anggota` berasal dari cache disk browser (`200:cache`), berisi data lama dari langkah (b). Permintaan kedua (`200:net`) adalah revalidasi di latar belakang. DOM tetap 2 baris.
- Penyebab: `Cache-Control: public, s-maxage=300, stale-while-revalidate=3600` (nilai kontrak) tanpa `max-age`. Browser mengabaikan `s-maxage` tetapi menerapkan `stale-while-revalidate`, sehingga Chrome boleh menyajikan salinan lama sampai ±1 jam. Landing tidak menyimpan data antar halaman (`once()` per muatan), jadi landing tidak perlu diubah.
- Perbaikan (`lib/http.ts`): daftar `public, max-age=0, must-revalidate, s-maxage=300`; detail `public, max-age=0, must-revalidate, s-maxage=60`. Browser selalu memvalidasi ulang; CDN/proxy tetap boleh 5 mnt / 1 mnt. `scripts/test-api.mjs` dan `docs/API.md` (bagian Cache + deviasi no. 8) diperbarui.
- **Untuk inapr-frontend:** perbarui `docs/KONTRAK-DATA.md` (bagian header cache) ke nilai di atas. Kode landing tidak perlu diubah.

### B — klik "Keluar" tidak berujung di /admin/login → CACAT TES (klik sebelum hydration)
- `app/admin/logout-button.tsx`: `POST /api/admin/logout` lalu `router.replace('/admin/login')`. Logout lewat API terbukti benar (sesi DB terhapus, cookie lama 401). Pemeriksaan keamanan tidak diubah.
- Penyebab: `page.clickButton()` mengklik tombol dari HTML render server sebelum React memasang `onClick` (hydration belum selesai). Klik diabaikan, sesi tetap hidup, jadi kedua tunggu (15+15 dtk ≈ 31 dtk) gagal. Gejala yang sama muncul acak pada "Setujui" di (c) saat reproduksi (run 1: B lulus, "Setujui" gagal).
- Perbaikan (`scripts/cdp-browser.mjs`): `clickButton` menunggu (maks. 10 dtk) sampai tombol punya properti `__reactProps$…` (tanda hydration), baru mengklik. Berlaku untuk semua klik e2e.

### Perubahan lain (tes saja)
- `scripts/cdp-browser.mjs`: mencatat status + asal respons (cache/jaringan) per permintaan.
- `scripts/e2e.mjs`: catatan `DIAG` (permintaan API cache/net, baris, URL akhir, galat `.adm-error`) hanya bila (c)/(f) gagal.

### Hasil akhir
- `npm run e2e` (dengan build): **LULUS 54, GAGAL 0**. Run kedua (`--skip-build`): 53 lulus, 0 gagal, 1 TIDAK DIJALANKAN (build dilewati).
- `npm run test:db`: 12/12. `npm run test:api` (terhadap `next start`, DB `inapr`): 122/122.
- `npm run lint`, `npm run typecheck`, `npm run build`: lulus. `npm run test:unit`: 148/148.
- Akhir: tidak ada proses node/next/browser sisa; port 3000 dan 3190 bebas; tidak ada koneksi MySQL sisa.

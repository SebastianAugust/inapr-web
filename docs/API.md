# API publik `/api/public/*`

Route handler Next (App Router) yang dipanggil landing same-origin. Sumber kebenaran bentuk data: `landing/docs/KONTRAK-DATA.md`
(salinan; sumbernya di inapr-frontend). Penyimpangan dari kontrak ada di bagian **Deviasi** di bawah.

Kode: route handler tipis di `app/api/public/**/route.ts`; logika di `lib/public-routes.ts` (alur endpoint), `lib/http.ts`
(JSON, galat, badan, asal, IP), `lib/validation.ts` (zod), `lib/rate-limit.ts`, `lib/sanitize.ts`, `lib/public-contract.ts`
(bentuk respons), `lib/public-data.ts` (cache). Akses DB lewat `lib/*.ts` (R3; query terparameter).

## Endpoint

| Metode | Path | Sukses | Galat |
| --- | --- | --- | --- |
| GET | `/api/public/members` | `200 {"items":[{nama, institusi}]}` (≤ 2000) | 503, 500 |
| GET | `/api/public/archives` | `200 {"items":[{tanggal, waktu, penyaji, institusi, tema, youtube_url, materi_url}]}` (≤ 500) | 503, 500 |
| GET | `/api/public/activities` | `200 {"items":[…]}` (≤ 1000, hanya terbit) | 503, 500 |
| GET | `/api/public/activities/{id}` | `200 {"item":{…}}` | 404 `not_found`, 503, 500 |
| GET | `/api/public/news` | `200 {"items":[{slug, judul, ringkasan?, tanggal, penulis, gambar_url}]}` (≤ 500, hanya Terbit) | 503, 500 |
| GET | `/api/public/news/{slug}` | `200 {"item":{…, "isi"}}` | 404 `not_found`, 503, 500 |
| GET | `/api/public/publications` | `200 {"items":[{id, judul, penulis, tahun, jenis, sumber, url}]}` (≤ 500, hanya terbit) | 503, 500 |
| POST | `/api/public/registrations` | `200 {"ok":true}` | 400, 403, 413, 415, 429, 503, 500 |
| POST | `/api/public/activities/{id}/register` | `200 {"ok":true}` | 400 (termasuk `pendaftaran ditutup`), 403, 404, 413, 415, 429, 503, 500 |
| POST | `/api/public/uploads` (R16, multipart) | `200 {"ok":true,"id":"<32 hex>"}` | 400, 403, 413, 415, 429, 503, 500 |

Path lain di bawah `/api/public` (termasuk `/api/public` sendiri) → `404 {"ok":false,"error":"not_found"}` untuk semua metode.

### Aturan umum

- Semua respons JSON `Content-Type: application/json; charset=utf-8`, termasuk galat: `{"ok":false,"error":"pesan singkat"}` (≤ 200 karakter,
  tanpa detail internal). Pengecualian: `OPTIONS` → `204` tanpa badan; `HEAD` → header saja.
- Header di semua respons `/api/*`: `X-Robots-Tag: noindex`; juga `X-Content-Type-Options: nosniff`. Tidak ada `Set-Cookie`, tidak ada header CORS.
- Metode lain → `405` JSON + `Allow` (`GET, HEAD, OPTIONS` untuk GET; `POST, OPTIONS` untuk POST). `OPTIONS` → `204` + `Allow` (tanpa CORS,
  jadi preflight lintas-situs gagal). Metode di luar daftar Next (mis. `TRACE`) dijawab Next sendiri (bukan JSON).
- `[id]` harus cocok `[A-Za-z0-9_-]{1,100}`, `[slug]` harus `[a-z0-9-]{1,120}`, diperiksa SEBELUM query; tidak cocok → `404 not_found`.
  Id kegiatan di DB numerik; id berpola valid tetapi bukan angka → `404`.
- GET hanya memilih kolom kontrak (SELECT eksplisit di lib) lalu membangun ulang setiap item field demi field (`lib/public-contract.ts`):
  item yang melanggar aturan wajib kontrak dibuang, URL non-`http(s)` menjadi `null`, teks dirapikan & dipotong ke batas kontrak.
  Tidak pernah dikirim: email, member_id, nomor_keanggotaan_lama, status, terbit, daftar/jumlah peserta, id internal anggota/arsip.
- DB tidak terjangkau / belum dikonfigurasi → `503 {"ok":false,"error":"layanan sedang tidak tersedia"}` + `Retry-After: 60`
  (landing: GET → data lokal; POST → "Pengiriman gagal, coba lagi", data tidak tersimpan; lihat "Tampilan di landing"). Galat DB lain → `500` generik.

### POST

Urutan pemeriksaan: (kegiatan: pola id → 404) → asal (403) → rate limit IP (429) → `Content-Type` (415) → ukuran (413) → JSON (400)
→ honeypot → validasi zod (400) → rate limit email (429) → DB.

- `Content-Type` wajib `application/json` (parameter `charset` hanya boleh `utf-8`), selain itu `415`.
- Badan ≤ 10 KB: `Content-Length` > 10 KB langsung `413`; tanpa Content-Length (chunked) dibaca streaming dan dihentikan begitu melewati 10 KB (`413`).
  Klien yang masih mengirim saat itu bisa melihat koneksi diputus.
- JSON harus valid UTF-8 dan berupa objek (bukan array/teks) → selain itu `400`.
- Validasi (zod, `lib/validation.ts`), lalu lib memvalidasi ulang (lapisan kedua):
  - `nama` 2–200, `institusi` 2–200 (peserta: opsional; kosong → tidak disimpan), setelah dirapikan (karakter kontrol & zero-width dibuang, spasi ganda → satu, pangkas).
  - `email` format valid, ≤ 254, disimpan huruf kecil.
  - `tahun_daftar` bilangan bulat JSON (bukan string) = tahun berjalan **WIB** atau tahun berikutnya.
  - `bukti_bayar` opsional, hanya URL `http(s)` absolut ≤ 2000.
  - `bukti_bayar_id` (R16) opsional, `[0-9a-f]{32}`; harus unggahan `temp` < 24 jam yang belum tertaut. Diperiksa di transaksi
    SEBELUM cek email duplikat → `400 "bukti bayar yang diunggah tidak ditemukan atau kedaluwarsa; unggah ulang berkasnya"`
    (jawaban sama untuk email baru maupun lama). Email duplikat → unggahan dihapus (tidak bisa dipakai ulang untuk menebak).
  - `persetujuan_privasi` wajib literal `true`.
  - Field tak dikenal dibuang (tidak pernah sampai DB). Pesan galat menyebut field pertama yang gagal, tanpa menggemakan nilai.
- Honeypot: field `alamat_web` terisi (selain absen/null/false/string kosong) → `200 {"ok":true}` palsu, tidak menyimpan apa pun.
- Sukses → `200 {"ok":true}` persis (tanpa id, tanpa gema data). Email sudah terdaftar / peserta sudah terdaftar di kegiatan itu →
  jawaban identik, tidak ada baris kedua. Waktu respons sukses/duplikat/honeypot disamakan ke ±400–500 ms.
- Kegiatan: tidak ada → `404`; tidak terbit atau `pendaftaran_dibuka` false → `400 {"ok":false,"error":"pendaftaran ditutup"}`.
- Semua respons POST dan semua galat `Cache-Control: no-store`.
- Log server (R11): setiap tolakan/pengabaian dicatat satu baris `[api] <registrations|activity-register> tolak: <alasan>` (asal 403, rate limit,
  badan tidak valid, validasi + pesan field, `kolom jebakan (honeypot) terisi; dijawab 200 tanpa menyimpan`, email sudah terdaftar, DB 503),
  tanpa badan, nama, email, atau IP.

### Tampilan di landing (kode status → pesan formulir)

Sumber: `landing/src/lib/submit-core.ts` (`interpretResponse`, `postJsonTo`) dan `landing/src/components/form/RegistrationForm.tsx`
(salinan inapr-frontend, diperiksa R13). Sukses **hanya** bila 2xx **dan** badan `{"ok":true}`.

| Respons server | Tampilan di landing |
| --- | --- |
| `200`/`201` + `{"ok":true}` (termasuk honeypot terisi dan email duplikat) | "Pendaftaran diterima…" |
| `400`/`422` + `{"ok":false,"error":"…"}` | "Server menolak data: {error}" (≤ 200 karakter, sebagai teks) |
| `409` + JSON | "Data ini sudah pernah didaftarkan" (server tidak memakai 409) |
| `429` | "Terlalu banyak percobaan…" |
| `403`, `413`, `415`, `500`, `503` **berbadan JSON** | "Pengiriman gagal — data belum tersimpan, coba lagi beberapa saat lagi" |
| `404`, `405`, `502`, `504`, status apa pun **tanpa** badan JSON (mis. HTML/gateway), `2xx` tanpa `ok:true`, jaringan putus, timeout 8 dtk, API tidak ada | "Pendaftaran online belum aktif" + tautan Kontak (data tidak terkirim) |

Kolom jebakan: landing **selalu** mengirim `alamat_web` (input DOM-nya bernama netral `isian_q7x2k`, tanpa label) dan tidak memutuskan apa pun
di klien; server yang menolak diam-diam (baris di atas). GET yang gagal (`503`/`500`/HTML/timeout) → data lokal / "belum ada" (`landing/src/data/api.ts`).

### Asal permintaan (CSRF)

Diterima bila `Sec-Fetch-Site` ∈ {`same-origin`, `none`} ATAU `Origin` sama dengan salah satu `APP_ORIGIN` (boleh beberapa, dipisah koma)
atau dengan header `Host`. Selain itu (termasuk tanpa kedua header, atau `Origin: null`) → `403`. Peramban modern selalu mengirim `Origin`
pada POST `fetch`, jadi formulir landing lolos. Landing menampilkan `403` (JSON) sebagai "Pengiriman gagal, coba lagi"; dalam praktik hanya terjadi untuk permintaan yang bukan dari situs sendiri
atau bila `APP_ORIGIN` salah konfigurasi (lihat log `[api] … tolak: asal tidak diizinkan (403)`).

### `POST /api/public/uploads` (R16, unggah bukti bayar)

Langkah pertama alur dua langkah (`bukti_bayar_id` di pendaftaran). Kode: `lib/upload-routes.ts` (alur), `lib/upload-core.ts`
(murni: baca badan, parser multipart, magic bytes, konfigurasi), `lib/uploads.ts` (disk + DB + purge + baca admin).

Urutan: asal (403) → fitur aktif (`UPLOAD_DIR`; 503 `unggah berkas belum tersedia`) → rate limit IP (429) → Content-Type
`multipart/form-data; boundary=…` (415) → ukuran (413) → multipart (400/413) → jenis (415) → kuota (503) → simpan → 200.

- **Badan**: `Content-Length` > 2 MB + 16 KB → 413 tanpa membaca; tanpa Content-Length dibaca streaming dan dihentikan
  begitu melewati batas (413). Tidak memakai `request.formData()` (membaca penuh tanpa batas).
- **Multipart**: parser sendiri; tepat SATU bagian `name="berkas"` dengan `filename` (nilainya diabaikan; boleh berisi `../`,
  NUL, kutip — tidak pernah dipakai/dicatat). Dua berkas, kolom lain, nama kolom lain, bukan berkas, kosong → 400.
  Content-Type bagian dari klien diabaikan.
- **Jenis (magic bytes)**: PNG (tanda tangan + IHDR + IEND di akhir), JPEG (`FF D8 FF` + EOI; data ekor diizinkan),
  PDF (`%PDF-1.0…1.7/2.0` + `%%EOF` di 2 KB terakhir). Ditolak 415: jenis lain (GIF, SVG, HTML, EXE, ZIP, teks…), struktur
  rusak, gambar memuat markup (`<script`, `<html`, `<svg`, `<iframe`, …: polyglot sederhana), PDF memuat
  `/JavaScript`, `/JS`, `/Launch`, `/EmbeddedFile(s)`, `/RichMedia`, `/XFA`, `/SubmitForm`, `/ImportData` (juga ber-`#xx`).
  Upaya terbaik: aliran PDF terkompresi tidak didekompresi; **tidak ada pemindaian antivirus**; tidak ada pemrosesan isi.
- **Simpan**: id = 16 byte acak (hex); berkas `UPLOAD_DIR/<2 hex>/<id>.<jpg|png|pdf>` (tulis `.part` 0600 → rename);
  baris `uploads` (`temp`, mime hasil deteksi, ukuran, SHA-256). Gagal INSERT → berkas dihapus.
- **Kuota** unggahan belum tertaut: `UPLOAD_MAX_TEMP_FILES` (200) / `UPLOAD_MAX_TEMP_MB` (100) → 503 + `Retry-After: 3600`.
- Sukses `200 {"ok":true,"id":"…"}` (satu-satunya POST publik yang mengembalikan id; id tidak memberi akses apa pun:
  tidak ada URL publik untuk berkas). `no-store`, tanpa Set-Cookie, tanpa CORS. Log: `[api] uploads tolak: <alasan>`
  (tanpa nama berkas, isi, atau IP).
- Unggahan yang tidak tertaut dalam 24 jam dihapus `npm run uploads:purge` (cron).

## Rate limit

| Kunci | Batas | Berlaku |
| --- | --- | --- |
| IP klien | 5 / menit **dan** 30 / jam (dibagi kedua endpoint POST; semua percobaan setelah cek asal dihitung, termasuk yang ditolak validasi) | POST |
| email (SHA-256, per jenis formulir: anggota / peserta) | 3 / jam | POST yang lolos validasi |
| IP klien, unggah (R16) | 2 / menit **dan** 5 / jam (terpisah dari batas POST formulir) | POST `/api/public/uploads` setelah cek asal & fitur aktif |

Melebihi → `429 {"ok":false,"error":"terlalu banyak percobaan, coba lagi nanti"}` + `Retry-After` (detik). Percobaan yang ditolak 429 tidak dihitung.
Implementasi: jendela geser (log stempel waktu) di memori proses, pembersihan tiap 60 detik, maks. 50.000 kunci (lebih → kunci tertua dibuang).

**Keterbatasan:** hilang saat restart/deploy; tidak dibagi antar-proses/instance (N proses ⇒ batas efektif N×); tidak tahan banjir dari sangat banyak IP.
Bila perlu: pindah ke tabel MySQL/Redis, tambah Turnstile/captcha.

## IP klien & proxy (asumsi Hostinger)

- Asumsi: di produksi Node (Hostinger, Node.js app) berjalan di belakang reverse proxy (LiteSpeed/nginx) yang **menambahkan** IP koneksi ke
  `X-Forwarded-For`. Entri paling kanan berasal dari proxy tepercaya; entri di kirinya bisa dipalsukan klien.
- `clientIp()` mengambil entri ke-`TRUST_PROXY_HOPS` dari kanan (default 1). Dua proxy berantai (mis. CDN + LiteSpeed) → `TRUST_PROXY_HOPS=2`.
- `CLIENT_IP_HEADER=x-real-ip` hanya bila proxy terbukti MENIMPA `X-Real-IP` (bukan meneruskan nilai dari klien).
- Tanpa proxy, Next mengisi `X-Forwarded-For` dengan alamat soket HANYA bila header itu belum ada, jadi klien yang terhubung langsung ke port
  Node bisa memalsukan IP (dan melewati batas per IP). Jangan membuka port Node langsung ke internet. `scripts/test-api.mjs` memanfaatkan
  perilaku ini di lokal untuk memberi tiap kasus IP sendiri.
- **Perlu dicek di Hostinger** (belum diverifikasi): kirim permintaan dengan `X-Forwarded-For: 1.2.3.4` dan lihat apakah proxy menambahkan IP asli di kanan.
  Bila proxy menimpa (bukan menambah) header itu, `TRUST_PROXY_HOPS=1` tetap benar. IP tidak bisa ditentukan → kunci `unknown` (semua berbagi batas).

## Cache

- `cacheComponents` aktif. Route handler GET memanggil `connection()` lebih dulu, jadi tidak diprerender saat `next build` (build tidak butuh MySQL)
  dan selalu dijalankan per permintaan.
- Data GET di-cache di memori proses Next dengan `use cache` (`lib/public-data.ts`): daftar `cacheLife({ stale: 60, revalidate: 60, expire: 600 })`,
  detail `{ 30, 30, 300 }`. Setelah `revalidate`, salinan lama disajikan sambil disegarkan di latar; DB mati sesaat tidak langsung memutus daftar.
  Hasil gagal TIDAK di-cache (fungsi melempar). Detail yang tidak ada (`null`) ikut di-cache singkat (id/slug sudah lolos pola).
- Tag: `public:members`, `public:archives`, `public:activities`, `public:news`, `public:publications`. Admin (R7/R8) sebaiknya memanggil
  `updateTag('<tag>')` (Server Action) atau `revalidateTag('<tag>', 'max')` (route handler) setelah mengubah data agar perubahan cepat tampil.
- Header: daftar `Cache-Control: public, max-age=0, must-revalidate, s-maxage=300`; detail
  `public, max-age=0, must-revalidate, s-maxage=60`; galat & POST `no-store`.
  `next.config.ts` memberi `no-store` ke `/api/*` lain, tetapi tidak menimpa `/api/public/*`.
- **Seberapa cepat perubahan admin tampil:** cache server Next diinvalidasi seketika (`updateTag`), browser selalu memvalidasi ulang,
  jadi tanpa CDN perubahan langsung tampil. Bila ada CDN/proxy yang menghormati `s-maxage`, data publik bisa **tertunda sampai
  5 menit** (detail 1 menit) kecuali CDN di-purge bersamaan dengan revalidasi (lihat `node_modules/next/dist/docs/01-app/02-guides/cdn-caching.md`).
- `stale-while-revalidate` sengaja TIDAK dipakai (R10): browser juga menerapkannya. Dengan nilai kontrak lama (`swr=3600`, tanpa `max-age`),
  Chrome menyajikan daftar lama dari cache disknya (terbukti di e2e: respons pertama `fromDiskCache`, data baru baru datang di latar),
  sehingga anggota yang baru disetujui tidak tampil di `/anggota` sampai ±1 jam.
- Saat DB mati, Next mencetak galat `PublicDataError` (dengan stack, tanpa data pribadi) per permintaan GET yang gagal; ini perilaku `use cache`.

## Contoh curl

```sh
curl -i http://localhost:3000/api/public/members
curl -i http://localhost:3000/api/public/activities/1
curl -i http://localhost:3000/api/public/news/berita-contoh-terbit

# POST butuh Origin (atau Sec-Fetch-Site: same-origin) yang cocok dengan situs:
curl -i -X POST http://localhost:3000/api/public/registrations \
  -H 'Content-Type: application/json' -H 'Origin: http://localhost:3000' \
  --data '{"nama":"Contoh Satu","email":"contoh@example.org","institusi":"Institut Contoh","tahun_daftar":2026,"persetujuan_privasi":true}'

curl -i -X POST http://localhost:3000/api/public/activities/1/register \
  -H 'Content-Type: application/json' -H 'Origin: http://localhost:3000' \
  --data '{"nama":"Contoh Dua","email":"dua@example.org","persetujuan_privasi":true}'
```

## Tes

- `npm run test:unit`: validasi, sanitize, bentuk kontrak, rate limit, badan/asal/IP/JSON (tanpa DB, tanpa server).
- `npm run test:api` (server harus berjalan; `API_BASE` default `http://localhost:3000`; memuat `.env.local` bila ada):
  semua kasus R4 (bentuk GET + aturan pemetaan landing, data privat, injeksi SQL di id/slug/badan, XSS, 413/415/400/403/405/429, honeypot,
  duplikat = satu baris + jawaban identik, kegiatan ditutup/tidak terbit/tidak ada, semua galat JSON). Tanpa MySQL, kasus DB ditandai
  `TIDAK DIJALANKAN`. Dengan `DB_*`, skrip memeriksa jumlah baris langsung dan menghapus data uji (`*@r4-test.example`) di akhir.
  Kasus kegiatan memakai data `db:seed:dev` (id 1 dibuka, id 2 ditutup, id 3 tidak terbit).

## Admin: `GET /admin/berkas/[id]` (R16)

Satu-satunya cara membaca berkas bukti bayar. Route handler di `app/admin/berkas/[id]/route.ts` → `lib/admin/upload-view-route.ts`.
Tanpa cookie sesi → proxy 307 ke `/admin/login`; sesi tidak valid → 401 JSON; semua peran admin boleh (pengurus memverifikasi
pendaftaran). Hanya unggahan `linked`; id tidak berpola/tidak ada/temp → 404. Ukuran + SHA-256 dicocokkan dengan DB.
Header: `Content-Type` = mime terdeteksi, `X-Content-Type-Options: nosniff`, `Content-Disposition: inline; filename="bukti-bayar-<pendaftaran>-<8 hex>.<ext>"`
(`?unduh=1` → `attachment`), `Content-Security-Policy: sandbox; default-src 'none'` (juga dipasang proxy & next.config agar sama),
`Cache-Control: no-store`, `Cross-Origin-Resource-Policy: same-origin`, `X-Frame-Options: DENY`. Setiap akses → `audit_log`
(`upload.view` / `upload.download`, entitas `uploads`, id berkas, "pendaftaran N"); audit gagal → berkas tidak disajikan.
Metode lain → 405.

## Deviasi dari KONTRAK-DATA.md

`landing/docs/KONTRAK-DATA.md` tidak diubah di repo ini (salinan). Sejak R12 sumbernya (inapr-frontend) sudah memuat butir 1, 2, 4, 5, 8
(tabel "Kenyataan server (web)"); butir lain tetap berlaku sebagai catatan:

1. Field opsional yang di kontrak bertipe `string` (bukan `string | null`) **dihilangkan** bila kosong, bukan `null`:
   kegiatan `jenis`, `tanggal`, `tanggal_selesai`; berita `ringkasan`. Landing sudah menangani field yang absen.
2. DB tidak tersedia → `503` (+ `Retry-After`), bukan `500`. Landing: GET jatuh ke data lokal; POST (503 JSON) "Pengiriman gagal, coba lagi"
   (data tidak tersimpan; jujur). "Belum aktif" hanya untuk respons non-JSON / 404 / 405 / 502 / 504 / timeout / API tidak ada.
3. `403` dipakai untuk permintaan lintas-situs / tanpa `Origin` (kontrak menyarankan tidak memakai 403 untuk penolakan yang ingin dijelaskan;
   ini bukan kasus pengguna landing).
4. Honeypot ditangani server: `alamat_web` terisi → `200 {"ok":true}` tanpa menyimpan + log alasan. Sejak R12 landing selalu mengirim field ini
   dan tidak lagi "pura-pura sukses" di klien (dulu: autofill bisa mengisi kolom "Alamat web" sehingga pendaftaran hilang diam-diam; R11).
5. `tahun_daftar` harus number JSON; string angka (`"2026"`) ditolak `400`. Tahun berjalan dihitung menurut WIB (UTC+7).
6. Tambahan: `HEAD`/`OPTIONS`, `404` JSON untuk path tak dikenal, `Retry-After` pada 429/503, `Cache-Control` detail lebih pendek (`s-maxage=60`).
7. Detail publikasi tidak diekspos (kontrak tidak memintanya).
8. `Cache-Control` (R10): `public, max-age=0, must-revalidate, s-maxage=300` (daftar), bukan `public, s-maxage=300, stale-while-revalidate=3600`.
   Alasan: `stale-while-revalidate` juga berlaku di browser, sehingga perubahan admin baru tampil sampai ±1 jam kemudian. Perbarui KONTRAK-DATA.md di inapr-frontend.

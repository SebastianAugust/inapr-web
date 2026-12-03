# Autentikasi admin (R6)

Login admin di `/admin/login`, sesi berbasis database (tabel `admin_sessions`), proteksi `/admin/**` dan `/api/admin/**`.
Tanpa dependency baru: `node:crypto` (scrypt, randomBytes, SHA-256, timingSafeEqual).

## Model ancaman singkat

| Ancaman | Penangkal |
| --- | --- |
| Tebak password online (brute force, credential stuffing) | Rate limit per IP (20/15 mnt, 100/jam) dan per email (10/15 mnt, kunci di-hash); akun dikunci 15 menit setelah 5 gagal berturut-turut; password minimal 12 karakter + daftar password umum. |
| Enumerasi akun | Satu pesan & status (401) untuk email tak ada / password salah / terkunci / nonaktif; scrypt tetap dijalankan (hash dummy bila email tak ada); durasi respons disamakan (≥ 400 ms). |
| Kebocoran isi DB | Password disimpan scrypt + salt acak; DB hanya menyimpan SHA-256 token sesi, bukan token. |
| Pencurian cookie lewat XSS | Cookie `HttpOnly`; token tidak pernah dibaca JavaScript. |
| CSRF | Cookie `SameSite=Strict` + setiap mutasi (POST/PUT/PATCH/DELETE) di `/admin/**` dan `/api/admin/**` wajib `Origin` = APP_ORIGIN/Host dan `Sec-Fetch-Site: same-origin` (bila ada). Diperiksa di proxy DAN di handler. |
| Session fixation | Token baru dibuat setiap login sukses; token lama dari cookie dicabut. |
| Sesi dicuri/terlupa | Kedaluwarsa menganggur 8 jam, mutlak 7 hari; logout mencabut di DB; ganti password mencabut semua sesi; akun nonaktif -> sesi ditolak. |
| Clickjacking | `X-Frame-Options: DENY` + `Content-Security-Policy: frame-ancestors 'none'`. |
| Cache/proxy/mesin pencari menyimpan halaman admin | `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow`, meta robots noindex. |
| Subdomain menimpa cookie | Produksi memakai nama `__Host-inapr_admin` (wajib Secure, Path=/, tanpa Domain). |
| Melewati proxy (matcher berubah, server action pindah) | Proxy hanya optimistis; `requireAdmin()` / `requireAdminApi()` memverifikasi sesi ke DB di setiap halaman, aksi, dan route. |

Di luar cakupan R6 (ditunda): reset password lewat email/SMTP, 2FA, rate limit lintas proses (rate limit masih di memori proses; lihat docs/API.md).

## Parameter hash password

Format: `scrypt$N$r$p$salt_b64$hash_b64` (base64 tanpa padding), contoh panjang ±100 karakter (kolom `VARCHAR(255)`).

- `N = 2^15 (32768)`, `r = 8`, `p = 1`, salt 16 byte acak, kunci 32 byte.
- Memori per hash ±128·N·r = **32 MiB**; waktu ±70–150 ms per hash di CPU biasa.
- `maxmem = 64 MiB`: default Node (32 MiB) tepat di bawah kebutuhan N=2^15/r=8 sehingga harus dinaikkan.
- Maksimal 2 hash bersamaan per proses (antrean) → puncak memori scrypt ±64 MiB, aman untuk shared hosting.
- OWASP menyarankan N=2^17 (128 MiB); dipilih 2^15 karena batas memori hosting. Password ≥ 12 karakter menutup selisihnya.
- `needsRehash()` mendeteksi hash dengan parameter lama → otomatis di-hash ulang saat login sukses berikutnya.
- Nilai hash di DB yang rusak/berparameter liar (N > 2^16, r > 16, dst.) ditolak tanpa dihitung (mencegah DoS).
- Perbandingan dengan `crypto.timingSafeEqual`.

Kebijakan password (`checkPasswordStrength`): 12–256 karakter, bukan password umum (daftar kecil + pola kata umum + angka),
minimal 5 karakter berbeda, tidak memuat bagian lokal email atau nama pemilik.

## Alur sesi

1. `POST /api/admin/login` (JSON `{ email, password }`): cek asal (403) → rate limit IP (429) → Content-Type/ukuran/JSON (415/413/400)
   → validasi (400) → rate limit email (429) → `attemptLogin()`.
2. Sukses: `gagal_login = 0`, token 32 byte acak → `admin_sessions(token_hash = SHA-256, kedaluwarsa = now+8 jam, dibuat = now)`,
   cookie `HttpOnly; SameSite=Strict; Path=/; Expires = dibuat+7 hari` (+ `Secure` dan awalan `__Host-` di produksi).
   Pembersihan sesi kedaluwarsa dijalankan di sini. `audit_log`: `login_sukses` / `login_gagal` / `akun_dikunci` (tanpa password/email).
3. Tiap permintaan admin: `proxy.ts` menolak cepat bila tidak ada cookie berformat token (redirect `/admin/login` atau 401 JSON).
   Lalu `requireAdmin()` (halaman/aksi) atau `requireAdminApi()` (route) mencari `token_hash` di DB, menolak bila kedaluwarsa
   menganggur/mutlak atau akun nonaktif (dan menghapus sesinya), lalu menggeser `kedaluwarsa` (paling sering sekali per 5 menit).
4. `POST /api/admin/logout`: hapus baris sesi + cookie (cookie tetap dihapus walau DB gagal → 503). `GET /api/admin/me` → `{ nama, peran }`.
5. Peran: `requireRole('superadmin')` (halaman → redirect `/admin`) / `requireAdminApi(req, { role: 'superadmin' })` (403). Superadmin mencakup pengurus.

Untuk R7/R8: setiap server component, server action, dan route admin WAJIB diawali `requireAdmin()` / `requireRole()` /
`requireAdminApi()` dari `lib/auth/dal.ts` (fungsi admin di `lib/*` sendiri tidak memeriksa sesi).
R7: server action admin memakai `authorizeAction(role?)` dari `lib/admin/server.ts` (asal + sesi DB + peran); lihat docs/ADMIN-PANEL.md.

## Membuat admin pertama

Prasyarat: `.env.local` berisi `DB_*` (lihat `.env.example`) dan migrasi sudah dijalankan (`npm run db:migrate`).

```
npm run admin:create
```

Skrip menanyakan email, nama, peran (default `superadmin` bila belum ada admin), lalu kata sandi dua kali secara tersembunyi.
Kata sandi lemah ditolak; email yang sudah ada ditolak. Kata sandi/hash tidak pernah dicetak dan tidak pernah diterima lewat argumen.
Bila stdin bukan terminal (mis. dipipe dari pengelola rahasia), jawaban dibaca per baris secara berurutan.

Ganti kata sandi (juga mencabut semua sesi dan membuka kunci):

```
npm run admin:create -- --reset-password admin@contoh.org
```

## Membuka kunci akun

Akun terbuka sendiri 15 menit setelah dikunci. Untuk membuka segera:

```
npm run admin:unlock -- admin@contoh.org
```

Setiap aksi skrip dicatat di `audit_log` (`admin_dibuat`, `password_direset`, `akun_dibuka`).

## Tes

- `npm run test:unit` → `tests/auth.unit.test.ts`: hash/verify, rehash, password lemah, token & flag cookie, sesi (menganggur, mutlak,
  throttle, nonaktif, logout, ganti password, pembersihan), login (sukses, gagal identik, hash dummy, kunci 5x, session fixation),
  CSRF, keputusan proxy, header. Logika login/sesi diuji dengan AuthStore memori yang meniru `lib/auth/store-mysql.ts`.
- `npm run test:auth` terhadap server berjalan (`API_BASE`, default http://localhost:3000): proteksi rute, CSRF, header, validasi,
  rate limit, cookie penghapus. Dengan DB lokal (DB_* di `.env.local`) juga membuat admin uji sementara dan menguji login nyata,
  kunci akun, sesi kedaluwarsa, logout, akun nonaktif.

## Berkas

`lib/auth/constants.ts` (konstanta, nama cookie), `password.ts`, `common-passwords.ts`, `session.ts` (token, cookie, validasi sesi),
`login.ts` (`attemptLogin`), `store.ts` (antarmuka) + `store-mysql.ts`, `request-guard.ts` (CSRF + keputusan proxy),
`dal.ts` (`requireAdmin`, `requireRole`, `requireAdminApi`), `admin-http.ts`, `routes.ts`; `proxy.ts`; `app/api/admin/{login,logout,me,[[...rest]]}`;
`app/admin/{layout,page,error,logout-button}.tsx`, `app/admin/login/{page,login-form}.tsx`, `app/admin/admin.css`;
`scripts/create-admin.mjs`, `scripts/test-auth.mjs`.

# Panel admin (R7 + R8 + R15 + R16)

Panel di `/admin` untuk pengurus INAPR. Login & sesi: `docs/ADMIN-AUTH.md`. R7: dasbor, pendaftaran, anggota, akun.
R8: kegiatan, peserta, arsip webinar, berita, publikasi, invoice, pengaturan nomor, audit log (tidak ada lagi halaman "segera").
R15: email SMTP + antrean email, lupa kata sandi admin. R16: berkas bukti bayar di detail pendaftaran.

## Peran

| Peran | Akses |
| --- | --- |
| `pengurus` | Dasbor, Pendaftaran, Anggota, modul konten R8 (kegiatan, peserta, arsip webinar, berita, publikasi, invoice), ganti kata sandi sendiri. |
| `superadmin` | Semua akses pengurus + Akun admin, Pengaturan nomor, Audit log (baca-saja), nomor keanggotaan lama di detail anggota, koreksi invoice Paid. |

Superadmin mencakup pengurus. Menu disaring per peran di server (`lib/admin/nav.ts`), tetapi menu BUKAN batas keamanan:

- setiap halaman memanggil `requireAdmin()` / `requireRole('superadmin')` (`lib/auth/dal.ts`) di dalam `<Suspense>`;
  peran kurang → dialihkan ke `/admin`, tanpa sesi → `/admin/login`;
- setiap server action diawali `authorizeAction(role?)` (`lib/admin/server.ts`): asal same-origin → sesi diverifikasi
  ke DB → peran. Tanpa sesi → redirect login; peran kurang → pesan "Akses ditolak" tanpa perubahan data;
- route handler `/api/admin/*` memakai `requireAdminApi()`;
- `proxy.ts` hanya pemeriksaan cepat (cookie ada + CSRF), bukan verifikasi.

## Peta halaman

| Path | Peran | Isi |
| --- | --- | --- |
| `/admin` | semua | Dasbor: kartu angka (pendaftaran menunggu, anggota aktif, kegiatan mendatang, invoice belum dibayar; satu query agregat) + 5 pendaftaran terbaru. Tanpa grafik. |
| `/admin/pendaftaran` | semua | Daftar pendaftaran: filter status (Menunggu/Disetujui/Ditolak), cari nama/email, 25 baris/halaman. |
| `/admin/pendaftaran/[id]` | semua | Data pemohon, bukti bayar (tautan http(s) saja, tab baru, `rel="noopener noreferrer"`), waktu persetujuan privasi, status; aksi Setujui / Tolak. |
| `/admin/anggota` | semua | Daftar anggota: filter status & tampil publik, cari (nama/email/institusi/Member ID), 25 baris/halaman, tautan Ekspor CSV. TANPA nomor lama. |
| `/admin/anggota/baru` | semua | Tambah anggota manual (Aktif, Member ID terbit otomatis). |
| `/admin/anggota/[id]` | semua | Detail + ubah (nama, email, institusi, tahun, status Aktif/Nonaktif, tampil publik) + Nonaktifkan. Nomor keanggotaan lama hanya untuk superadmin. |
| `/api/admin/members/export` | semua | CSV (nama, institusi, email, status, tahun) sesuai filter; maks. 10.000 baris; dicatat di audit_log (jumlah baris saja). |
| `/admin/akun` | superadmin | Daftar akun admin + buat akun (password sementara sekali tampil). |
| `/admin/akun/[id]` | superadmin | Ganti peran, reset password, cabut semua sesi, nonaktifkan/aktifkan. |
| `/admin/kata-sandi` | semua | Ganti kata sandi sendiri. |
| `/admin/kegiatan` | semua | Daftar kegiatan: cari (tema/penyaji/institusi/lokasi), filter jenis, terbit, tanggal dari–sampai; kolom jumlah peserta (tautan ke peserta). 25/halaman. |
| `/admin/kegiatan/baru` | semua | Buat kegiatan (jenis, tanggal, tanggal_selesai ≥ tanggal, waktu, tema ≤300, penyaji, institusi, lokasi, deskripsi ≤5000 teks, URL YouTube/materi http(s), pendaftaran dibuka, terbit). |
| `/admin/kegiatan/[id]` | semua | Ringkasan + ubah + hapus (konfirmasi dua tahap; ditolak bila ada peserta/invoice terkait → saran hapus centang Terbit). |
| `/admin/peserta` | semua | Pilih kegiatan (cari, filter jenis) dengan jumlah peserta. |
| `/admin/peserta/[id]` | semua | Peserta kegiatan `id`: cari nama/email/institusi, filter kehadiran, ubah kehadiran (Terdaftar/Hadir/Tidak Hadir), hapus (konfirmasi; ditolak bila berinvoice), "Buat invoice", Ekspor CSV. |
| `/api/admin/participants/export?kegiatan=&q=` | semua | CSV peserta (nama, email, institusi, status_kehadiran, terdaftar); maks. 10.000 baris; anti CSV-injection; dicatat audit. |
| `/admin/arsip-webinar`, `/baru`, `/[id]` | semua | CRUD arsip webinar (tanggal, waktu, penyaji, institusi, tema, URL YouTube/materi). Impor dari data lokal landing TIDAK dibuat (ditunda). |
| `/admin/berita`, `/baru`, `/[id]` | semua | Daftar (filter Draft/Terbit, cari judul/slug/penulis); buat/ubah/hapus; slug otomatis unik dari judul atau diisi manual `[a-z0-9-]{1,120}`; ringkasan ≤500; isi ≤20000 teks (baris kosong = paragraf) + pratinjau teks; tanggal; penulis; URL gambar http(s); status. |
| `/admin/publikasi`, `/baru`, `/[id]` | semua | CRUD publikasi (judul ≤300, penulis, tahun 1900–2100, jenis Prosiding/Jurnal/Lainnya, sumber, URL http(s), terbit); filter jenis/terbit, cari. |
| `/admin/invoice` | semua | Daftar invoice: filter status, cari nomor/nama; tautan ke anggota/peserta. |
| `/admin/invoice/baru?anggota=ID` / `?peserta=ID` | semua | Buat invoice untuk anggota ATAU peserta (jumlah > 0; nomor otomatis atomik `INV-[TAHUN]-[NOMOR]`). Dibuka dari detail anggota / daftar peserta. |
| `/admin/invoice/[id]` | semua | Detail + ubah status (hanya transisi sah untuk peran; konfirmasi dua tahap). |
| `/admin/pengaturan-nomor` | superadmin | Lihat/ubah pola (hanya token [TAHUN], [NOMOR]) dan penghitung (hanya naik; peringatan + konfirmasi dua tahap); contoh nomor berikutnya. |
| `/admin/audit-log` | superadmin | Baca-saja: filter admin, aksi, tanggal (hari WIB) dari–sampai; 25/halaman. |
| `/admin/antrean-email` | superadmin | R15. Antrean email: filter status (Menunggu/Terkirim/Gagal), jenis, penerima DISAMARKAN (`pe***@domain`), subjek, percobaan, kode galat singkat, waktu kirim. TANPA isi email. Tombol **Kirim ulang** (konfirmasi dua tahap) untuk Menunggu/Gagal → audit `email.resend`. |
| `/admin/berkas/[id]` | semua | R16. Route handler (bukan halaman): menyajikan berkas bukti bayar TERTAUT dengan header aman (lihat "Bukti bayar (R16)"); `?unduh=1` = unduh. Diaudit. |
| `/admin/lupa-sandi` | tanpa sesi | R15. Formulir email → jawaban selalu sama. Tanpa SMTP/APP_ORIGIN: hanya pesan "hubungi superadmin". |
| `/admin/atur-ulang/[token]` | tanpa sesi | R15. Formulir kata sandi baru (token 30 menit, sekali pakai). Membuka halaman tidak memakai token. |

## Modul konten (R8)

- Pola tiap aksi: `authorizeAction()` (pengaturan nomor: `'superadmin'`) → zod (`lib/admin/content-schemas.ts`) → alur murni
  (`lib/admin/content-flows.ts`, dependensi disuntik) → `lib/*` (validasi lapis kedua, transaksi, `audit_log`) →
  `invalidateAndRefresh(tags)` (`lib/admin/server.ts`: `updateTag` per tag publik + `refresh()` halaman panel).
- Tag publik yang diinvalidasi: kegiatan → `public:activities`; arsip → `public:archives`; berita → `public:news`;
  publikasi → `public:publications`. Peserta, invoice, pengaturan nomor = data privat (hanya `refresh()`).
- Teks konten (tema, deskripsi, judul, isi, nama peserta) disimpan apa adanya sebagai TEKS dan dirender React (di-escape);
  tanpa HTML/Markdown, tanpa `dangerouslySetInnerHTML`. URL hanya http(s) (zod + lib), ditampilkan lewat `ExternalLink`.
- Hapus kegiatan: dalam transaksi baris dikunci, dihitung peserta & invoice (via peserta); ada → `conflict` (field `peserta`/`invoice`).
  Hapus peserta berinvoice → ditolak. Unggah berkas/gambar tidak ada (hanya URL).
- Berita: slug kosong saat buat → `slugify(judul)` unik (`-2`, `-3`, …); saat ubah kosong → slug lama dipertahankan; slug duplikat → galat di field slug.
  Hanya `Terbit` yang muncul di `/api/public/news` dan `/api/public/news/{slug}` (halaman `/berita/{slug}`).
- Invoice: `createInvoice` menerbitkan nomor dalam transaksi yang sama (generator atomik R3). Transisi (`canTransitionInvoice`):
  Pending→Paid/Failed, Failed→Pending/Paid, Paid→lainnya hanya superadmin (diperiksa ulang di transaksi `FOR UPDATE`). Tanpa pembayaran online.
- Pengaturan nomor: penghitung tidak boleh turun (dicek di alur dan lagi di lib dengan `FOR UPDATE`); setiap ubah → `number_setting.update` di audit.
- Komponen bersama baru: `TextArea`, `SelectField`, `CheckboxField`, `RowActionForm` (form aksi satu baris, opsional konfirmasi dua tahap)
  di `form-bits.tsx`; `FilterForm` mendukung filter tanggal dan tanpa kotak cari. Enum konten: `lib/content-constants.ts`.

## Alur verifikasi pendaftaran

1. Pemohon mengirim formulir publik → `POST /api/public/registrations` → anggota `Pending` + pendaftaran `Pending` (R4).
2. Pengurus membuka `/admin/pendaftaran?status=Pending` → detail.
3. **Setujui** (konfirmasi dua tahap inline) → `approveRegistrationAction` → `verifyRegistration(id, 'Approved')` dalam SATU transaksi:
   kunci baris (`FOR UPDATE`) → harus `Pending` → Member ID dari generator atomik (dipakai ulang bila anggota sudah punya) →
   anggota `Active` + `tampil_di_publik = 1` → pendaftaran `Approved` + `pengurus_id` → `audit_log` (`registration.approve`, member_id).
   Lalu `updateTag('public:members')` (GET /api/public/members langsung mutakhir) dan email "disetujui" berisi Member ID (antrean R15).
   Member ID yang terbit ditampilkan.
4. **Tolak** → alasan wajib 1–500 karakter (zod di aksi + `verifyRegistration`) → anggota `Rejected`, tidak tampil →
   `audit_log` (`registration.reject`, tanpa alasan/nama/email) → email "ditolak" berisi alasan (antrean R15).
5. Aksi ganda dicegah dua lapis: tombol nonaktif selama/ setelah aksi dan hilang bila status bukan Pending; server menolak
   bila status bukan `Pending` ("sudah diproses sebelumnya") sehingga klik ganda/paralel tidak menerbitkan ID ganda.

## Bukti bayar (R16)

- Detail pendaftaran (`/admin/pendaftaran/[id]`) menampilkan "Berkas bukti bayar": **Lihat bukti** (tab baru,
  `rel="noopener noreferrer"`) dan **Unduh** + jenis & ukuran; di bawahnya "Tautan bukti bayar" (URL lama, tetap didukung).
- `GET /admin/berkas/[id]` (`lib/admin/upload-view-route.ts`): sesi wajib (tanpa cookie → login; sesi tidak valid → 401),
  semua peran. Hanya unggahan yang tertaut ke pendaftaran; ukuran + SHA-256 dicek terhadap DB. Header: mime hasil deteksi
  server, `nosniff`, `inline`/`attachment` dengan nama aman `bukti-bayar-<pendaftaran>-<8 hex>.<ext>`,
  `Content-Security-Policy: sandbox; default-src 'none'`, `no-store`. Isi berkas tidak pernah dirender/diproses server.
- Setiap akses dicatat `upload.view` / `upload.download` (id berkas + "pendaftaran N", tanpa isi/nama). Audit gagal → tidak disajikan.
- PDF: dengan CSP `sandbox`, sebagian peramban (Chrome) bisa menolak menampilkan PDF inline (penampil PDF tidak jalan di
  dokumen ter-sandbox) — pakai **Unduh** lalu buka di penampil PDF lokal. Gambar tampil inline.
- Retensi: berkas mengikuti pendaftarannya (pendaftaran/anggota dihapus → baris `uploads` ikut terhapus lewat CASCADE dan
  berkasnya disapu `npm run uploads:purge`). Opsional `UPLOAD_RETENTION_DAYS=N`: berkas pendaftaran yang sudah
  Disetujui/Ditolak > N hari dihapus (audit `upload.retensi`).

## Email (R15)

- `lib/mailer.ts`: konfigurasi `SMTP_*`/`MAIL_*` + kirim lewat `nodemailer`. Tanpa `SMTP_HOST`: NOOP (log `[mailer] email
  dilewati` + jenis, tanpa alamat) dan TIDAK ada baris antrean.
- `lib/email-outbox.ts` (`createOutboxMailer`): aksi Setujui/Tolak menyimpan email ke `email_outbox` (`pending`) lalu
  mengirimnya SETELAH respons (`after()`); hasil `sent` atau `failed` + kode galat singkat (mis. `ECONNECTION`, `EENVELOPE 550`,
  tanpa pesan mentah/alamat). Kegagalan menyimpan/mengirim TIDAK menggagalkan aksi admin (ditangkap di `lib/admin/flows.ts`).
- Klaim kirim atomik (`dikunci_sampai`, 2 menit) mencegah aksi admin, `mail:flush`, dan Kirim ulang mengirim baris yang sama dua kali.
- `npm run mail:flush` (cron, lihat `docs/DEPLOY-HOSTINGER.md` §10a): kirim ulang `pending`/`failed` (maks. 10 percobaan otomatis),
  hapus `sent` > 30 hari dan token reset lama.
- Isi (`lib/mail-templates.ts`): teks + HTML minimal, bahasa Indonesia, tanpa gambar/pelacak/aset eksternal; nama, alasan,
  Member ID di-escape di HTML; subjek tetap; CR/LF dibuang dari header; penerima tunggal divalidasi ketat (tanpa koma/CR/LF).
- **Formulir publik TIDAK mengirim email** (pendaftaran anggota, pendaftaran kegiatan): mencegah situs dipakai sebagai pengirim
  spam ke alamat orang lain (siapa pun bisa mengetik alamat siapa pun). Email hanya dipicu aksi admin dan permintaan reset
  admin (yang hanya terkirim ke akun admin yang ada). Keputusan R15; dijaga `tests/mail.unit.test.ts`.

## Lupa kata sandi (R15)

- `POST /api/admin/lupa-sandi {email}`: rate limit 5/15 mnt + 20/jam per IP, 3/jam per email (di-hash); jawaban SELALU sama
  (200 + pesan baku) untuk email dikenal, tak dikenal, atau akun nonaktif; durasi diratakan (≥ 700 ms + jitter) dan email
  dikirim setelah respons. Hanya akun aktif yang menerima tautan.
- Token 32 byte acak (base64url); DB hanya menyimpan SHA-256 (`admin_password_resets`); 30 menit; sekali pakai; permintaan
  baru membatalkan token lama. Tautan dibangun dari origin pertama `APP_ORIGIN` (bukan header Host).
- `POST /api/admin/atur-ulang {token, baru, konfirmasi}`: 10/15 mnt per IP; token tidak valid/kedaluwarsa/terpakai → satu pesan
  generik. Kata sandi: kebijakan R6 (`checkPasswordStrength`, ≥ 12, bukan umum, tanpa nama/email) dan berbeda dari yang lama;
  lemah/konfirmasi salah TIDAK menghabiskan token. Sukses (transaksi, `FOR UPDATE`): hash baru, buka kunci, cabut SEMUA sesi
  admin itu, audit `password_reset_selesai`. Permintaan dicatat `password_reset_diminta` (tanpa email/token).
- Email reset tidak lewat `email_outbox` (memuat token). Gagal kirim → dicatat (kode saja); pengguna meminta ulang.
- Tanpa SMTP atau `APP_ORIGIN`: halaman menampilkan "hubungi superadmin", API 503, tidak ada token dibuat. Jalur lama tetap:
  superadmin reset di `/admin/akun/<id>` atau `npm run admin:create -- --reset-password <email>`.

## Anggota

- Tambah manual → `registerNewMember` (Active + Member ID atomik, audit `member.create`).
- Ubah → `updateMember` (audit hanya nama field) + `setMemberStatus` bila status berubah. Status di formulir hanya Aktif/Nonaktif;
  menjadi Aktif wajib sudah punya Member ID; Pending/Rejected hanya berubah lewat verifikasi.
- Nonaktifkan → `setMemberStatus('Inactive')` (konfirmasi dua tahap; data tidak dihapus).
- Setiap perubahan → `updateTag('public:members')`.
- Ekspor CSV: kolom `nama, institusi, email, status, tahun` (`MEMBER_CSV_HEADER`). Email ikut sejak R14, keputusan pemilik
  proyek, seragam dengan ekspor peserta (lihat `docs/AUDIT-KEAMANAN.md` R-03 untuk catatan retensi/privasi). TANPA Member ID
  dan nomor lama. Hanya admin yang login (`requireAdminApi`); tiap ekspor dicatat di audit_log tanpa isi data. SEMUA sel
  (termasuk email) yang diawali `=`, `+`, `-`, `@`, tab, CR (juga setelah spasi awal) diberi awalan `'` (anti CSV/formula
  injection); BOM UTF-8, CRLF.

## Akun admin (superadmin)

- Buat akun → password sementara 20 karakter acak (±120 bit), di-hash scrypt, ditampilkan SEKALI di layar; tidak dicatat.
- Reset password → password sementara baru, buka kunci, cabut semua sesi akun itu.
- Ganti peran berlaku seketika (peran dibaca dari DB tiap permintaan). Nonaktifkan → semua sesinya dicabut.
- Pengaman: tidak bisa mengubah akun sendiri dari panel; harus tersisa ≥ 1 superadmin aktif (dicek dalam transaksi dengan `FOR UPDATE`).
- Pilihan "paksa ganti saat login berikutnya" TIDAK dibuat (perlu kolom baru); diganti password sementara sekali tampil.
- Ganti kata sandi sendiri: verifikasi kata sandi lama, kebijakan kekuatan R6, batas 5 percobaan/15 menit per admin,
  sesi lain dicabut, sesi sekarang tetap.

## Konvensi UI

- Gaya di `app/admin/admin.css` (token Fiery Contrast, terang/gelap otomatis, kontras AA, fokus terlihat, ≥ 360 px).
  Gerak hanya transisi warna 100 ms (dimatikan bila `prefers-reduced-motion`). Tanpa dependency UI.
- Tautan "Lewati ke konten" → `<main id="konten">`; tombol Menu (layar < 900 px, `aria-expanded`, Escape menutup).
- Tabel dengan `<caption>` dan `scope`; filter/cari = formulir GET (`next/form`), divalidasi ulang di server; LIKE di-escape.
- Konfirmasi aksi berbahaya: `ConfirmSubmit` (dua tahap inline), tanpa `alert()/confirm()`.
- Semua nilai dirender sebagai teks oleh React (tanpa `dangerouslySetInnerHTML`).
- Komponen bersama: `app/admin/_components/{admin-chrome,form-bits,list-tools}.tsx`; logika murni: `lib/admin/*`.

## Tes

- `npm run test:unit` → `tests/admin.unit.test.ts` (R7) + `tests/admin-content.unit.test.ts` (R8, tanpa DB): halaman R8 di path final
  memanggil DAL (superadmin untuk pengaturan nomor/audit log), aksi diawali authorizeAction, audit log tanpa mutasi; validasi tiap formulir
  (batas panjang, `javascript:`/`data:`/relatif ditolak, tanggal terbalik, slug, tahun, jumlah, pola nomor); alur (invalidasi tag,
  hapus kegiatan berpeserta/berinvoice ditolak, slug duplikat, transisi invoice pengurus vs superadmin, penghitung hanya naik);
  CSV peserta aman; XSS berita/kegiatan ter-escape.
- `npm run test:db` → kasus R8 terhadap MySQL (peserta publik → daftar admin, hapus ditolak, slug unik, Terbit vs Draft, transisi invoice,
  penghitung, audit). Butuh MySQL lokal.
- R15: `tests/mail.unit.test.ts` (isi email, header-injection, konfigurasi, kirim ke SMTP tiruan `tests/helpers/fake-smtp.mjs`,
  akses rute) dan `npm run test:db` bagian R15 (setujui/tolak → email, SMTP mati → failed → flush → sent, Kirim ulang + audit,
  retensi, NOOP, reset token benar/salah/lemah/kedaluwarsa/dipakai ulang/paralel, sesi dicabut, log tanpa alamat/token);
  `npm run e2e` bagian (j) lewat server + browser.
- R16: `tests/upload.unit.test.ts` (multipart, magic bytes, polyglot, konfigurasi UPLOAD_DIR, nama aman, rute statis),
  `npm run test:db` bagian R16 (unggah → temp → tautan sekali pakai, enumerasi email, baca admin + audit, berkas diubah,
  purge temp/yatim/retensi, kuota, tanpa UPLOAD_DIR, log), `npm run test:api` (kasus HTTP unggah), `npm run e2e` bagian (k)
  (formulir + berkas di browser → admin "Lihat bukti" → Setujui; akses tanpa sesi/peran; berkas palsu → kirim tanpa berkas).
- `npm run test:admin` (server berjalan) → proteksi 29 halaman, aksi tanpa sesi/asal asing, ekspor anggota & peserta 401/405/503;
  bagian DB (R7 + R8: peran, XSS, peserta, CSV, berita publik) butuh MySQL lokal.
- `npm run test:e2e-admin` (R7) dan `npm run test:e2e-admin-content` (R8) → browser headless via CDP (`scripts/cdp-browser.mjs`):
  berita Terbit → `/api/public/news` + detail; Draft tidak; kegiatan → POST peserta publik → daftar admin; CSV; hapus ditolak. Butuh MySQL lokal.

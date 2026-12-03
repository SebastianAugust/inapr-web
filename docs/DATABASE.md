# Database (MySQL / MariaDB)

Produksi: Hostinger, MySQL/MariaDB diakses lewat `127.0.0.1` (bukan `localhost`). Tidak ada Supabase lagi.
Skema: `db/migrations/001_init.sql` (rujukan gabungan: `db/schema.sql`). Lapisan akses: `lib/db.ts` + `lib/*.ts` (server-only).

## Diagram tabel

```mermaid
erDiagram
  admins ||--o{ admin_sessions : "admin_id (CASCADE)"
  admins ||--o{ registrations : "pengurus_id (SET NULL)"
  admins ||--o{ audit_log : "admin_id (SET NULL)"
  members ||--o{ registrations : "anggota_id (CASCADE)"
  members ||--o{ invoices : "anggota_id (SET NULL)"
  activities ||--o{ activity_participants : "kegiatan_id (RESTRICT)"
  activity_participants ||--o{ invoices : "peserta_id (RESTRICT)"

  admins {
    int id PK
    varchar email UK
    varchar nama
    varchar kata_sandi_hash
    enum peran
    bool aktif
    int gagal_login
    datetime terkunci_sampai
    datetime login_terakhir
  }
  admin_sessions {
    bigint id PK
    int admin_id FK
    char token_hash UK
    datetime kedaluwarsa
    datetime dibuat
    varchar ip
    varchar user_agent
  }
  members {
    int id PK
    varchar member_id UK
    varchar nama
    varchar email UK
    varchar institusi
    smallint tahun_daftar
    enum status
    bool tampil_di_publik
    varchar nomor_keanggotaan_lama UK
  }
  registrations {
    int id PK
    int anggota_id FK
    enum status
    varchar bukti_bayar
    int pengurus_id FK
    varchar alasan_penolakan
    datetime persetujuan_privasi_at
  }
  number_settings {
    int id PK
    varchar jenis UK
    varchar pola
    int penghitung_terakhir
  }
  invoices {
    int id PK
    varchar nomor_invoice UK
    int anggota_id FK
    int peserta_id FK
    decimal jumlah
    enum status
  }
  activities {
    int id PK
    varchar jenis
    date tanggal
    date tanggal_selesai
    varchar waktu
    varchar tema
    text deskripsi
    bool pendaftaran_dibuka
    bool terbit
  }
  activity_archives {
    int id PK
    date tanggal
    varchar waktu
    varchar penyaji
    varchar tema
  }
  activity_participants {
    int id PK
    int kegiatan_id FK
    varchar nama
    varchar email
    enum status_kehadiran
    datetime persetujuan_privasi_at
  }
  news {
    int id PK
    varchar slug UK
    varchar judul
    mediumtext isi
    date tanggal
    enum status
  }
  publications {
    int id PK
    varchar judul
    smallint tahun
    enum jenis
    bool terbit
  }
  audit_log {
    bigint id PK
    int admin_id FK
    varchar aksi
    varchar entitas
    varchar entitas_id
    text detail
  }
  schema_migrations {
    varchar nama PK
    datetime dijalankan_pada
  }
```

Semua tabel punya `created_at` (+ `updated_at` kecuali tabel log/sesi). Waktu disimpan **UTC** (`SET time_zone = '+00:00'` per koneksi;
driver `timezone: 'Z'`). Kolom `DATE` dikembalikan sebagai string `YYYY-MM-DD`; `DECIMAL` sebagai string.

Batas panjang = KONTRAK-DATA: nama/penyaji/institusi 200, tema 300, lokasi 300, deskripsi 5000 (dicek aplikasi; kolom TEXT),
waktu 40, URL 2000, email 254, slug 120, judul berita 200, ringkasan 500, isi berita 20000 (dicek aplikasi; MEDIUMTEXT), judul/penulis/sumber publikasi 300.

## Aturan bisnis penting

| Aturan | Di mana |
| --- | --- |
| Nomor member/invoice **atomik**: `SELECT ... FOR UPDATE` di `number_settings`, naikkan penghitung, format pola `[TAHUN]`/`[NOMOR]` (padding 3), simpan, dalam transaksi pemanggil. Tanpa fallback: pengaturan tidak ada = galat. Rollback = penghitung ikut kembali. | `lib/id_generator.ts`, `lib/rules.ts` |
| Penghitung global (tidak reset per tahun); hanya boleh naik (`updateNumberSetting`). Tahun = `tahun_daftar` anggota, atau tahun berjalan WIB. | `lib/id_generator.ts` |
| Pendaftaran publik: normalisasi (spasi tunggal, pangkas, buang karakter kontrol, email huruf kecil), `persetujuan_privasi` wajib `true`, tahun = tahun berjalan/berikutnya; member `Pending` + registrasi `Pending` dalam **satu transaksi**. Email sudah ada → `{ ok: true, duplicate: true }` tanpa insert (balapan dicegah UNIQUE). | `lib/registrations.ts` |
| Verifikasi (BR-08): satu transaksi, baris dikunci, status harus `Pending` (cegah persetujuan ganda). Approved → Member ID terbit (atau dipakai ulang bila sudah ada), `Active`, `tampil_di_publik = 1`. Rejected → anggota `Rejected`, tidak tampil. Selalu `audit_log`. | `lib/registrations.ts` |
| Anggota `Pending` wajib punya email (CHECK `chk_members_pending_email` + validasi aplikasi). Anggota lama boleh tanpa email/institusi/tahun. | skema, `lib/members.ts` |
| Peserta kegiatan: kegiatan harus ada, `terbit = 1`, `pendaftaran_dibuka = 1`; duplikat (kegiatan, email) → `duplicate: true`. | `lib/webinar_registrations.ts` |
| Invoice: tepat satu dari anggota/peserta, jumlah > 0 (DECIMAL(12,2)); transisi `Pending→Paid/Failed`, `Failed→Pending/Paid`, `Paid→*` hanya superadmin. | `lib/invoices.ts`, `lib/rules.ts` |
| Hapus kegiatan berpeserta / peserta ber-invoice ditolak (FK RESTRICT → `conflict`). | skema |
| Berita: slug otomatis dari judul (huruf kecil, tanda hubung, unik dengan akhiran `-2`, `-3`, ...), tidak berubah saat judul diubah. Publik hanya `Terbit`. | `lib/news.ts` |
| Mutasi admin menulis `audit_log` di transaksi yang sama; `detail` tanpa data pribadi (hanya nama field / transisi status / nomor). | `lib/audit.ts` |

Bentuk hasil lib: `{ ok: true, ... } | { ok: false, code, field? }` dengan `code` ∈ `invalid`, `not_found`, `duplicate`, `conflict`,
`unavailable`, `db_error` (+ khusus: `not_pending`, `closed`). Pesan/galat MySQL tidak pernah diteruskan; log server hanya memuat
kode/errno/sqlState (pesan MySQL bisa memuat nilai baris, mis. email duplikat).

## Kolom PRIVAT (tidak boleh keluar lewat API publik)

| Tabel | Kolom |
| --- | --- |
| members | `email`, `member_id`, `nomor_keanggotaan_lama` (juga tidak ada di daftar admin default; hanya detail superadmin), `id`, `status`, `tahun_daftar`, `tampil_di_publik` |
| registrations | seluruh tabel (termasuk `bukti_bayar`, `alasan_penolakan`) |
| activity_participants | seluruh tabel (nama, email, institusi peserta) |
| invoices, admins, admin_sessions, audit_log, number_settings | seluruh tabel |

Publik hanya: anggota `nama, institusi` (Active + tampil); arsip `tanggal, waktu, penyaji, institusi, tema, youtube_url, materi_url`;
kegiatan terbit (field kontrak); berita Terbit (field kontrak, `isi` hanya di detail); publikasi terbit. Fungsi publik memilih kolom
eksplisit dan memetakan DTO field per field (tidak ada `SELECT *`).

## Menjalankan

```bash
cp .env.example .env.local      # isi DB_* (jangan commit .env.local)
npm run db:migrate              # migrasi berurutan, sekali per berkas, tercatat di schema_migrations
npm run db:migrate -- --status  # daftar migrasi [x] sudah / [ ] belum
npm run db:seed:dev             # data CONTOH palsu (ditolak bila NODE_ENV=production atau DB_HOST bukan lokal)
npm run test:unit               # tes murni (tanpa DB)
npm run test:db                 # tes integrasi; membuat DB `${DB_NAME}_test`, menghapusnya di akhir
```

Migrasi baru: `db/migrations/NNN_nama.sql` (urut nama), idempoten (`IF NOT EXISTS`, `INSERT IGNORE`), lalu perbarui `db/schema.sql`.
Tes integrasi butuh hak `CREATE/DROP DATABASE` (root lokal); bila MySQL tidak bisa dihubungi suite di-skip dengan tanda "TIDAK DIJALANKAN".

## Kompatibilitas MySQL 8 / MariaDB 10.6+

- InnoDB, `utf8mb4` / `utf8mb4_unicode_ci` (bukan `utf8mb4_0900_ai_ci` yang hanya MySQL). Tanpa tipe JSON, tanpa kolom generated, tanpa CTE/window di lib.
- `CHECK` ditegakkan di MySQL ≥ 8.0.16 dan MariaDB ≥ 10.2; di MySQL lebih lama diabaikan diam-diam, karena itu aturan yang sama juga dicek di aplikasi.
- DDL tidak transaksional di kedua mesin (implicit commit): migrasi dibungkus transaksi untuk DML-nya saja, jadi berkas harus idempoten.
- Waktu: `UTC_TIMESTAMP()` dipakai eksplisit di aplikasi; `DEFAULT CURRENT_TIMESTAMP` mengikuti `time_zone` sesi yang diset `+00:00` (offset numerik, tidak butuh tabel zona waktu).
- `LIKE` memakai escape bawaan backslash (`lib/normalize.ts escapeLike`); asumsi `sql_mode` tanpa `NO_BACKSLASH_ESCAPES` (bawaan kedua mesin dan Hostinger).
- mysql2 memakai flag `FOUND_ROWS`, jadi `affectedRows` = baris yang cocok (dipakai untuk deteksi `not_found`).
- Query memakai `pool.query()` dengan placeholder `?` (escaping driver, bukan prepared statement server) agar `LIMIT ?` aman di kedua mesin;
  `lib/db.ts` menolak parameter non-primitif (objek/array) untuk mencegah ekspansi objek mysql2.
- Pool: `connectionLimit` 5, `maxIdle` 2, `idleTimeout` 60 dtk, keep-alive, di-cache di `globalThis` (aman saat HMR). `mysql2` di `serverExternalPackages`.

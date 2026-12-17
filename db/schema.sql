-- schema.sql — RUJUKAN gabungan semua migrasi (db/migrations/*.sql), urut nama berkas.
-- JANGAN dijalankan langsung untuk instalasi yang sudah ada; pakai `npm run db:migrate`.
-- Perbarui berkas ini setiap kali menambah migrasi.

-- ===== 001_init.sql =====
-- 001_init.sql — skema awal INAPR (R3)
-- Target: MySQL 8.0.16+ dan MariaDB 10.6+. InnoDB, utf8mb4 / utf8mb4_unicode_ci.
-- Tanpa fitur khusus satu mesin: tanpa JSON, tanpa utf8mb4_0900_*, tanpa kolom generated.
-- Semua waktu disimpan dalam UTC (koneksi aplikasi memakai SET time_zone = '+00:00').
-- DDL di MySQL/MariaDB tidak transaksional, jadi setiap pernyataan idempoten (IF NOT EXISTS / INSERT IGNORE).
-- Batas panjang kolom mengikuti landing/docs/KONTRAK-DATA.md.

CREATE TABLE IF NOT EXISTS schema_migrations (
  nama            VARCHAR(190) NOT NULL,
  dijalankan_pada DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (nama)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Admin dan sesi (dipakai R6). kata_sandi_hash = scrypt, tidak pernah password polos.
CREATE TABLE IF NOT EXISTS admins (
  id              INT UNSIGNED NOT NULL AUTO_INCREMENT,
  email           VARCHAR(254) NOT NULL,
  nama            VARCHAR(200) NOT NULL,
  kata_sandi_hash VARCHAR(255) NOT NULL,
  peran           ENUM('superadmin','pengurus') NOT NULL DEFAULT 'pengurus',
  aktif           TINYINT(1)   NOT NULL DEFAULT 1,
  gagal_login     INT UNSIGNED NOT NULL DEFAULT 0,
  terkunci_sampai DATETIME     NULL,
  login_terakhir  DATETIME     NULL,
  created_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at      DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_admins_email (email)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS admin_sessions (
  id          BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  admin_id    INT UNSIGNED    NOT NULL,
  token_hash  CHAR(64)        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  kedaluwarsa DATETIME        NOT NULL,
  dibuat      DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ip          VARCHAR(45)     NULL,
  user_agent  VARCHAR(255)    NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_admin_sessions_token (token_hash),
  KEY idx_admin_sessions_admin (admin_id),
  KEY idx_admin_sessions_kedaluwarsa (kedaluwarsa),
  CONSTRAINT fk_admin_sessions_admin FOREIGN KEY (admin_id) REFERENCES admins (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Anggota. Anggota lama (impor R5) boleh tanpa email/institusi/tahun.
-- PRIVAT: email, member_id, nomor_keanggotaan_lama (tidak pernah keluar lewat API publik).
CREATE TABLE IF NOT EXISTS members (
  id                     INT UNSIGNED NOT NULL AUTO_INCREMENT,
  member_id              VARCHAR(50)  NULL,
  nama                   VARCHAR(200) NOT NULL,
  email                  VARCHAR(254) NULL,
  institusi              VARCHAR(200) NULL,
  tahun_daftar           SMALLINT UNSIGNED NULL,
  status                 ENUM('Pending','Active','Inactive','Rejected') NOT NULL DEFAULT 'Pending',
  tampil_di_publik       TINYINT(1)   NOT NULL DEFAULT 0,
  nomor_keanggotaan_lama VARCHAR(20)  NULL,
  created_at             DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at             DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_members_member_id (member_id),
  UNIQUE KEY uq_members_email (email),
  UNIQUE KEY uq_members_nomor_lama (nomor_keanggotaan_lama),
  KEY idx_members_publik (status, tampil_di_publik, nama),
  KEY idx_members_nama (nama),
  CONSTRAINT chk_members_pending_email CHECK (status <> 'Pending' OR email IS NOT NULL)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS registrations (
  id                     INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  anggota_id             INT UNSIGNED  NOT NULL,
  status                 ENUM('Pending','Approved','Rejected') NOT NULL DEFAULT 'Pending',
  bukti_bayar            VARCHAR(2000) NULL,
  pengurus_id            INT UNSIGNED  NULL,
  alasan_penolakan       VARCHAR(500)  NULL,
  persetujuan_privasi_at DATETIME      NOT NULL,
  created_at             DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at             DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_registrations_anggota (anggota_id),
  KEY idx_registrations_pengurus (pengurus_id),
  KEY idx_registrations_status (status, created_at),
  CONSTRAINT fk_registrations_anggota FOREIGN KEY (anggota_id) REFERENCES members (id) ON DELETE CASCADE,
  CONSTRAINT fk_registrations_pengurus FOREIGN KEY (pengurus_id) REFERENCES admins (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Penomoran atomik (BR-21 member, BR-24/FR-013 invoice). Penghitung global, hanya naik.
CREATE TABLE IF NOT EXISTS number_settings (
  id                  INT UNSIGNED NOT NULL AUTO_INCREMENT,
  jenis               VARCHAR(30)  NOT NULL,
  pola                VARCHAR(100) NOT NULL,
  penghitung_terakhir INT UNSIGNED NOT NULL DEFAULT 0,
  updated_at          DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_number_settings_jenis (jenis)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO number_settings (jenis, pola, penghitung_terakhir) VALUES
  ('member',  'INAPR-[TAHUN]-[NOMOR]', 0),
  ('invoice', 'INV-[TAHUN]-[NOMOR]',   0);

-- Kegiatan (katalog publik /api/public/activities). id numerik = id di URL /kegiatan/{id}.
CREATE TABLE IF NOT EXISTS activities (
  id                 INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  jenis              VARCHAR(50)   NOT NULL DEFAULT 'Kegiatan',
  tanggal            DATE          NULL,
  tanggal_selesai    DATE          NULL,
  waktu              VARCHAR(40)   NULL,
  tema               VARCHAR(300)  NOT NULL,
  penyaji            VARCHAR(200)  NULL,
  institusi          VARCHAR(200)  NULL,
  lokasi             VARCHAR(300)  NULL,
  deskripsi          TEXT          NULL,
  youtube_url        VARCHAR(2000) NULL,
  materi_url         VARCHAR(2000) NULL,
  pendaftaran_dibuka TINYINT(1)    NOT NULL DEFAULT 0,
  terbit             TINYINT(1)    NOT NULL DEFAULT 0,
  created_at         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at         DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_activities_terbit_tanggal (terbit, tanggal),
  KEY idx_activities_jenis (jenis, tanggal)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Arsip webinar lama (/api/public/archives).
CREATE TABLE IF NOT EXISTS activity_archives (
  id          INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  tanggal     DATE          NOT NULL,
  waktu       VARCHAR(40)   NULL,
  penyaji     VARCHAR(200)  NULL,
  institusi   VARCHAR(200)  NULL,
  tema        VARCHAR(300)  NOT NULL,
  youtube_url VARCHAR(2000) NULL,
  materi_url  VARCHAR(2000) NULL,
  created_at  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_activity_archives_tanggal (tanggal)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Peserta kegiatan. PRIVAT seluruhnya (tidak ada daftar peserta di API publik).
-- Hapus kegiatan berpeserta ditolak (RESTRICT).
CREATE TABLE IF NOT EXISTS activity_participants (
  id                     INT UNSIGNED NOT NULL AUTO_INCREMENT,
  kegiatan_id            INT UNSIGNED NOT NULL,
  nama                   VARCHAR(200) NOT NULL,
  email                  VARCHAR(254) NOT NULL,
  institusi              VARCHAR(200) NULL,
  status_kehadiran       ENUM('Terdaftar','Hadir','Tidak Hadir') NOT NULL DEFAULT 'Terdaftar',
  persetujuan_privasi_at DATETIME     NOT NULL,
  created_at             DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at             DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_activity_participants_kegiatan_email (kegiatan_id, email),
  CONSTRAINT fk_activity_participants_kegiatan FOREIGN KEY (kegiatan_id) REFERENCES activities (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS invoices (
  id            INT UNSIGNED   NOT NULL AUTO_INCREMENT,
  nomor_invoice VARCHAR(50)    NOT NULL,
  anggota_id    INT UNSIGNED   NULL,
  peserta_id    INT UNSIGNED   NULL,
  jumlah        DECIMAL(12,2)  NOT NULL,
  status        ENUM('Pending','Paid','Failed') NOT NULL DEFAULT 'Pending',
  created_at    DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME       NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_invoices_nomor (nomor_invoice),
  KEY idx_invoices_anggota (anggota_id),
  KEY idx_invoices_peserta (peserta_id),
  KEY idx_invoices_status (status, created_at),
  CONSTRAINT fk_invoices_anggota FOREIGN KEY (anggota_id) REFERENCES members (id) ON DELETE SET NULL,
  CONSTRAINT fk_invoices_peserta FOREIGN KEY (peserta_id) REFERENCES activity_participants (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Berita (/api/public/news). isi = teks biasa, bukan HTML.
CREATE TABLE IF NOT EXISTS news (
  id         INT UNSIGNED  NOT NULL AUTO_INCREMENT,
  slug       VARCHAR(120)  NOT NULL,
  judul      VARCHAR(200)  NOT NULL,
  ringkasan  VARCHAR(500)  NULL,
  isi        MEDIUMTEXT    NULL,
  tanggal    DATE          NOT NULL,
  penulis    VARCHAR(200)  NULL,
  gambar_url VARCHAR(2000) NULL,
  status     ENUM('Draft','Terbit') NOT NULL DEFAULT 'Draft',
  created_at DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  UNIQUE KEY uq_news_slug (slug),
  KEY idx_news_status_tanggal (status, tanggal)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Publikasi (/api/public/publications).
CREATE TABLE IF NOT EXISTS publications (
  id         INT UNSIGNED      NOT NULL AUTO_INCREMENT,
  judul      VARCHAR(300)      NOT NULL,
  penulis    VARCHAR(300)      NULL,
  tahun      SMALLINT UNSIGNED NULL,
  jenis      ENUM('Prosiding','Jurnal','Lainnya') NOT NULL DEFAULT 'Lainnya',
  sumber     VARCHAR(300)      NULL,
  url        VARCHAR(2000)     NULL,
  terbit     TINYINT(1)        NOT NULL DEFAULT 0,
  created_at DATETIME          NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME          NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_publications_terbit_tahun (terbit, tahun)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Jejak audit. detail = ringkasan singkat tanpa data pribadi (tanpa email/nomor lama/password).
CREATE TABLE IF NOT EXISTS audit_log (
  id         BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  admin_id   INT UNSIGNED    NULL,
  aksi       VARCHAR(64)     NOT NULL,
  entitas    VARCHAR(50)     NOT NULL,
  entitas_id VARCHAR(64)     NULL,
  detail     TEXT            NULL,
  ip         VARCHAR(45)     NULL,
  created_at DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id),
  KEY idx_audit_log_admin (admin_id),
  KEY idx_audit_log_created (created_at),
  KEY idx_audit_log_entitas (entitas, entitas_id),
  CONSTRAINT fk_audit_log_admin FOREIGN KEY (admin_id) REFERENCES admins (id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ===== 002_email_outbox_password_reset.sql =====
-- 002_email_outbox_password_reset.sql — antrean email + reset kata sandi admin (R15)
-- Hanya MENAMBAH tabel (idempoten: CREATE TABLE IF NOT EXISTS). Target sama dengan 001: MySQL 8.0.16+ / MariaDB 10.6+.
-- Semua waktu UTC.

-- Antrean email keluar (notifikasi anggota disetujui/ditolak). Ditulis aksi admin, dikirim seketika (best effort) dan
-- dikirim ulang oleh `npm run mail:flush` (cron). `galat` = kode singkat TANPA data pribadi (mis. "ECONNECTION",
-- "EENVELOPE 550"); tidak pernah pesan galat mentah (bisa memuat alamat). `dikunci_sampai` mencegah dua pengirim
-- (aksi admin dan flush) mengirim baris yang sama bersamaan. Retensi: status sent > 30 hari dihapus mail:flush.
-- Email reset kata sandi TIDAK lewat tabel ini (isinya memuat token rahasia).
CREATE TABLE IF NOT EXISTS email_outbox (
  id             BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  jenis          VARCHAR(40)     NOT NULL,
  penerima       VARCHAR(254)    NOT NULL,
  subjek         VARCHAR(200)    NOT NULL,
  isi            MEDIUMTEXT      NOT NULL,
  isi_html       MEDIUMTEXT      NULL,
  status         ENUM('pending','sent','failed') NOT NULL DEFAULT 'pending',
  percobaan      INT UNSIGNED    NOT NULL DEFAULT 0,
  galat          VARCHAR(100)    NULL,
  dikunci_sampai DATETIME        NULL,
  created_at     DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at     DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  sent_at        DATETIME        NULL,
  PRIMARY KEY (id),
  KEY idx_email_outbox_status (status, created_at),
  KEY idx_email_outbox_sent (sent_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Token reset kata sandi admin. Hanya SHA-256 token yang disimpan (token mentah hanya ada di email).
-- Kedaluwarsa 30 menit, sekali pakai (dipakai_pada). Baris lama dibersihkan mail:flush dan saat permintaan baru.
CREATE TABLE IF NOT EXISTS admin_password_resets (
  id           BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  admin_id     INT UNSIGNED    NOT NULL,
  token_hash   CHAR(64)        CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  kedaluwarsa  DATETIME        NOT NULL,
  dipakai_pada DATETIME        NULL,
  dibuat       DATETIME        NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ip           VARCHAR(45)     NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_admin_password_resets_token (token_hash),
  KEY idx_admin_password_resets_admin (admin_id),
  KEY idx_admin_password_resets_kedaluwarsa (kedaluwarsa),
  CONSTRAINT fk_admin_password_resets_admin FOREIGN KEY (admin_id) REFERENCES admins (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- ===== 003_uploads.sql (R16) =====
CREATE TABLE IF NOT EXISTS uploads (
  id              CHAR(32)      CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  path            VARCHAR(64)   CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  mime            VARCHAR(40)   NOT NULL,
  ukuran          INT UNSIGNED  NOT NULL,
  sha256          CHAR(64)      CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
  status          ENUM('temp','linked') NOT NULL DEFAULT 'temp',
  registration_id INT UNSIGNED  NULL,
  created_at      DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  linked_at       DATETIME      NULL,
  PRIMARY KEY (id),
  UNIQUE KEY uq_uploads_path (path),
  KEY idx_uploads_status (status, created_at),
  KEY idx_uploads_registration (registration_id),
  CONSTRAINT fk_uploads_registration FOREIGN KEY (registration_id) REFERENCES registrations (id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

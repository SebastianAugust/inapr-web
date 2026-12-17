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

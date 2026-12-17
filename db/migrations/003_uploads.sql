-- 003_uploads.sql — unggahan bukti bayar (R16)
-- Hanya MENAMBAH tabel (idempoten: CREATE TABLE IF NOT EXISTS). Target sama dengan 001: MySQL 8.0.16+ / MariaDB 10.6+.
-- Semua waktu UTC.
--
-- Berkas disimpan di UPLOAD_DIR (di luar folder public dan folder aplikasi), TIDAK PERNAH disajikan langsung.
-- `path` = path RELATIF terhadap UPLOAD_DIR berbentuk "<2 hex>/<32 hex>.<jpg|png|pdf>" (nama acak; nama asli berkas
-- tidak disimpan). `mime` = hasil deteksi magic bytes di server (bukan Content-Type/ekstensi kiriman klien).
-- status temp   = sudah diunggah, belum tertaut ke pendaftaran; dihapus `npm run uploads:purge` setelah 24 jam.
-- status linked = tertaut ke registrations.id (sekali tautan). Pendaftaran dihapus -> baris ikut terhapus (CASCADE);
--                 berkasnya dihapus uploads:purge (sapuan berkas yatim).
-- (Tanpa CHECK status/registration_id: MySQL melarang CHECK pada kolom ber-aksi FK; dijaga di lib/uploads.ts.)
-- Tanpa IP, tanpa nama berkas asli (data pribadi / masukan penyerang).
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

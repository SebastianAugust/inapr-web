CREATE TABLE `anggota` (
	`id` int AUTO_INCREMENT NOT NULL,
	`nomor_anggota` char(11),
	`email` varchar(254) NOT NULL,
	`nama` varchar(150) NOT NULL,
	`institusi` varchar(200) NOT NULL,
	`telepon` varchar(32) NOT NULL,
	`area_riset` json NOT NULL,
	`profil_singkat` text,
	`foto_path` varchar(255),
	`tampil_di_direktori` boolean NOT NULL DEFAULT true,
	`status_pendaftaran` enum('menunggu','disetujui','ditolak') NOT NULL DEFAULT 'menunggu',
	`alasan_penolakan` text,
	`disetujui_pada` datetime,
	`disetujui_oleh` int,
	`berlaku_sampai` date,
	`dibuat_pada` datetime NOT NULL,
	`diperbarui_pada` datetime NOT NULL,
	CONSTRAINT `anggota_id` PRIMARY KEY(`id`),
	CONSTRAINT `anggota_nomor_unik` UNIQUE(`nomor_anggota`),
	CONSTRAINT `anggota_email_unik` UNIQUE(`email`)
);
--> statement-breakpoint
CREATE TABLE `berita` (
	`id` int AUTO_INCREMENT NOT NULL,
	`slug` varchar(160) NOT NULL,
	`judul` varchar(200) NOT NULL,
	`kategori` enum('berita','kegiatan','pengumuman') NOT NULL DEFAULT 'berita',
	`ringkasan` varchar(500) NOT NULL,
	`isi` mediumtext NOT NULL,
	`gambar_path` varchar(255),
	`status` enum('draf','terbit') NOT NULL DEFAULT 'draf',
	`terbit_pada` datetime,
	`dibuat_pada` datetime NOT NULL,
	`diperbarui_pada` datetime NOT NULL,
	CONSTRAINT `berita_id` PRIMARY KEY(`id`),
	CONSTRAINT `berita_slug_unik` UNIQUE(`slug`)
);
--> statement-breakpoint
CREATE TABLE `counter_nomor` (
	`jenis` enum('anggota','sertifikat') NOT NULL DEFAULT 'anggota',
	`tanggal` date NOT NULL,
	`terakhir` smallint unsigned NOT NULL DEFAULT 0,
	CONSTRAINT `counter_nomor_pk` PRIMARY KEY(`jenis`,`tanggal`)
);
--> statement-breakpoint
CREATE TABLE `kegiatan` (
	`id` int AUTO_INCREMENT NOT NULL,
	`slug` varchar(160) NOT NULL,
	`judul` varchar(200) NOT NULL,
	`jenis` enum('webinar','seminar','workshop') NOT NULL,
	`mulai` datetime NOT NULL,
	`selesai` datetime,
	`lokasi_atau_tautan` varchar(500),
	`deskripsi` text,
	`status` enum('draf','terbit') NOT NULL DEFAULT 'draf',
	`gambar_path` varchar(255),
	`kuota` int unsigned,
	`tampil_di_beranda` boolean NOT NULL DEFAULT false,
	`sertifikat_aktif` boolean NOT NULL DEFAULT true,
	`tautan_materi` varchar(500),
	`dibuat_pada` datetime NOT NULL,
	`diperbarui_pada` datetime NOT NULL,
	CONSTRAINT `kegiatan_id` PRIMARY KEY(`id`),
	CONSTRAINT `kegiatan_slug_unik` UNIQUE(`slug`)
);
--> statement-breakpoint
CREATE TABLE `kode_masuk` (
	`id` int AUTO_INCREMENT NOT NULL,
	`anggota_id` int NOT NULL,
	`hash_kode` char(64) NOT NULL,
	`hash_token` char(64) NOT NULL,
	`kedaluwarsa` datetime NOT NULL,
	`dipakai` boolean NOT NULL DEFAULT false,
	`percobaan` tinyint unsigned NOT NULL DEFAULT 0,
	`dibuat_pada` datetime NOT NULL,
	CONSTRAINT `kode_masuk_id` PRIMARY KEY(`id`),
	CONSTRAINT `kode_masuk_token_unik` UNIQUE(`hash_token`)
);
--> statement-breakpoint
CREATE TABLE `log_audit` (
	`id` int AUTO_INCREMENT NOT NULL,
	`pelaku_id` int,
	`aksi` varchar(64) NOT NULL,
	`objek` varchar(128),
	`detail` json,
	`waktu` datetime NOT NULL,
	CONSTRAINT `log_audit_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `pembayaran` (
	`id` int AUTO_INCREMENT NOT NULL,
	`anggota_id` int NOT NULL,
	`jenis` enum('daftar','perpanjang') NOT NULL,
	`jumlah` int unsigned NOT NULL,
	`bukti_path` varchar(255),
	`status` enum('menunggu','diterima','ditolak') NOT NULL DEFAULT 'menunggu',
	`diperiksa_oleh` int,
	`diperiksa_pada` datetime,
	`catatan` text,
	`dibuat_pada` datetime NOT NULL,
	CONSTRAINT `pembayaran_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `pendaftar_kegiatan` (
	`id` int AUTO_INCREMENT NOT NULL,
	`kegiatan_id` int NOT NULL,
	`nama` varchar(150) NOT NULL,
	`email` varchar(254) NOT NULL,
	`anggota_id` int,
	`hadir` boolean NOT NULL DEFAULT false,
	`hadir_pada` datetime,
	`dibuat_pada` datetime NOT NULL,
	CONSTRAINT `pendaftar_kegiatan_id` PRIMARY KEY(`id`),
	CONSTRAINT `pendaftar_kegiatan_email_unik` UNIQUE(`kegiatan_id`,`email`)
);
--> statement-breakpoint
CREATE TABLE `pengaturan` (
	`kunci` varchar(64) NOT NULL,
	`nilai` text NOT NULL,
	`diperbarui_oleh` int,
	`diperbarui_pada` datetime NOT NULL,
	CONSTRAINT `pengaturan_kunci` PRIMARY KEY(`kunci`)
);
--> statement-breakpoint
CREATE TABLE `pengguna_admin` (
	`id` int AUTO_INCREMENT NOT NULL,
	`email` varchar(254) NOT NULL,
	`hash_sandi` varchar(255) NOT NULL,
	`nama` varchar(150) NOT NULL,
	`peran` enum('superadmin','admin') NOT NULL DEFAULT 'admin',
	`aktif` boolean NOT NULL DEFAULT true,
	`terakhir_masuk` datetime,
	`dibuat_pada` datetime NOT NULL,
	`diperbarui_pada` datetime NOT NULL,
	CONSTRAINT `pengguna_admin_id` PRIMARY KEY(`id`),
	CONSTRAINT `pengguna_admin_email_unik` UNIQUE(`email`)
);
--> statement-breakpoint
CREATE TABLE `pengingat_terkirim` (
	`id` int AUTO_INCREMENT NOT NULL,
	`anggota_id` int NOT NULL,
	`jenis` varchar(32) NOT NULL,
	`berlaku_sampai` date NOT NULL,
	`dikirim_pada` datetime NOT NULL,
	CONSTRAINT `pengingat_terkirim_id` PRIMARY KEY(`id`),
	CONSTRAINT `pengingat_unik` UNIQUE(`anggota_id`,`jenis`,`berlaku_sampai`)
);
--> statement-breakpoint
CREATE TABLE `pesan_kontak` (
	`id` int AUTO_INCREMENT NOT NULL,
	`nama` varchar(150) NOT NULL,
	`email` varchar(254) NOT NULL,
	`topik` enum('keanggotaan','kegiatan','kerja_sama','lainnya') NOT NULL DEFAULT 'lainnya',
	`pesan` text NOT NULL,
	`dibaca_pada` datetime,
	`dibuat_pada` datetime NOT NULL,
	CONSTRAINT `pesan_kontak_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `publikasi` (
	`id` int AUTO_INCREMENT NOT NULL,
	`judul` varchar(300) NOT NULL,
	`penulis` varchar(500) NOT NULL,
	`penerbit` varchar(200),
	`tahun` smallint unsigned NOT NULL,
	`jenis` enum('prosiding','jurnal','buletin') NOT NULL,
	`tautan` varchar(500),
	`berkas_path` varchar(255),
	`status` enum('draf','terbit') NOT NULL DEFAULT 'draf',
	`dibuat_pada` datetime NOT NULL,
	`diperbarui_pada` datetime NOT NULL,
	CONSTRAINT `publikasi_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `reset_sandi` (
	`id` int AUTO_INCREMENT NOT NULL,
	`pengguna_admin_id` int NOT NULL,
	`hash_token` char(64) NOT NULL,
	`kedaluwarsa` datetime NOT NULL,
	`dipakai` boolean NOT NULL DEFAULT false,
	`dibuat_pada` datetime NOT NULL,
	CONSTRAINT `reset_sandi_id` PRIMARY KEY(`id`),
	CONSTRAINT `reset_sandi_token_unik` UNIQUE(`hash_token`)
);
--> statement-breakpoint
CREATE TABLE `sertifikat` (
	`id` int AUTO_INCREMENT NOT NULL,
	`kode` varchar(32) NOT NULL,
	`pendaftar_kegiatan_id` int NOT NULL,
	`terbit_pada` datetime NOT NULL,
	CONSTRAINT `sertifikat_id` PRIMARY KEY(`id`),
	CONSTRAINT `sertifikat_kode_unik` UNIQUE(`kode`),
	CONSTRAINT `sertifikat_pendaftar_unik` UNIQUE(`pendaftar_kegiatan_id`)
);
--> statement-breakpoint
CREATE TABLE `sesi` (
	`id` char(64) NOT NULL,
	`jenis` enum('admin','anggota') NOT NULL,
	`subjek_id` int NOT NULL,
	`kedaluwarsa` datetime NOT NULL,
	`dibuat_pada` datetime NOT NULL,
	CONSTRAINT `sesi_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `anggota` ADD CONSTRAINT `anggota_disetujui_oleh_pengguna_admin_id_fk` FOREIGN KEY (`disetujui_oleh`) REFERENCES `pengguna_admin`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `kode_masuk` ADD CONSTRAINT `kode_masuk_anggota_id_anggota_id_fk` FOREIGN KEY (`anggota_id`) REFERENCES `anggota`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `log_audit` ADD CONSTRAINT `log_audit_pelaku_id_pengguna_admin_id_fk` FOREIGN KEY (`pelaku_id`) REFERENCES `pengguna_admin`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `pembayaran` ADD CONSTRAINT `pembayaran_anggota_id_anggota_id_fk` FOREIGN KEY (`anggota_id`) REFERENCES `anggota`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `pembayaran` ADD CONSTRAINT `pembayaran_diperiksa_oleh_pengguna_admin_id_fk` FOREIGN KEY (`diperiksa_oleh`) REFERENCES `pengguna_admin`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `pendaftar_kegiatan` ADD CONSTRAINT `pendaftar_kegiatan_kegiatan_id_kegiatan_id_fk` FOREIGN KEY (`kegiatan_id`) REFERENCES `kegiatan`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `pendaftar_kegiatan` ADD CONSTRAINT `pendaftar_kegiatan_anggota_id_anggota_id_fk` FOREIGN KEY (`anggota_id`) REFERENCES `anggota`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `pengaturan` ADD CONSTRAINT `pengaturan_diperbarui_oleh_pengguna_admin_id_fk` FOREIGN KEY (`diperbarui_oleh`) REFERENCES `pengguna_admin`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `pengingat_terkirim` ADD CONSTRAINT `pengingat_terkirim_anggota_id_anggota_id_fk` FOREIGN KEY (`anggota_id`) REFERENCES `anggota`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `reset_sandi` ADD CONSTRAINT `reset_sandi_pengguna_admin_id_pengguna_admin_id_fk` FOREIGN KEY (`pengguna_admin_id`) REFERENCES `pengguna_admin`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `sertifikat` ADD CONSTRAINT `sertifikat_pendaftar_kegiatan_id_pendaftar_kegiatan_id_fk` FOREIGN KEY (`pendaftar_kegiatan_id`) REFERENCES `pendaftar_kegiatan`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `anggota_status_dibuat_idx` ON `anggota` (`status_pendaftaran`,`dibuat_pada`);--> statement-breakpoint
CREATE INDEX `anggota_status_berlaku_idx` ON `anggota` (`status_pendaftaran`,`berlaku_sampai`);--> statement-breakpoint
CREATE INDEX `anggota_direktori_idx` ON `anggota` (`status_pendaftaran`,`tampil_di_direktori`,`nama`);--> statement-breakpoint
CREATE INDEX `anggota_nama_idx` ON `anggota` (`nama`);--> statement-breakpoint
CREATE INDEX `berita_status_terbit_idx` ON `berita` (`status`,`terbit_pada`);--> statement-breakpoint
CREATE INDEX `kegiatan_status_mulai_idx` ON `kegiatan` (`status`,`mulai`);--> statement-breakpoint
CREATE INDEX `kegiatan_jenis_mulai_idx` ON `kegiatan` (`jenis`,`mulai`);--> statement-breakpoint
CREATE INDEX `kode_masuk_anggota_idx` ON `kode_masuk` (`anggota_id`,`dibuat_pada`);--> statement-breakpoint
CREATE INDEX `kode_masuk_kedaluwarsa_idx` ON `kode_masuk` (`kedaluwarsa`);--> statement-breakpoint
CREATE INDEX `log_audit_waktu_idx` ON `log_audit` (`waktu`);--> statement-breakpoint
CREATE INDEX `log_audit_pelaku_idx` ON `log_audit` (`pelaku_id`,`waktu`);--> statement-breakpoint
CREATE INDEX `log_audit_objek_idx` ON `log_audit` (`objek`);--> statement-breakpoint
CREATE INDEX `pembayaran_anggota_idx` ON `pembayaran` (`anggota_id`,`dibuat_pada`);--> statement-breakpoint
CREATE INDEX `pembayaran_status_idx` ON `pembayaran` (`status`,`dibuat_pada`);--> statement-breakpoint
CREATE INDEX `pendaftar_kegiatan_anggota_idx` ON `pendaftar_kegiatan` (`anggota_id`);--> statement-breakpoint
CREATE INDEX `pendaftar_kegiatan_hadir_idx` ON `pendaftar_kegiatan` (`kegiatan_id`,`hadir`);--> statement-breakpoint
CREATE INDEX `pesan_kontak_dibuat_idx` ON `pesan_kontak` (`dibuat_pada`);--> statement-breakpoint
CREATE INDEX `publikasi_status_tahun_idx` ON `publikasi` (`status`,`tahun`);--> statement-breakpoint
CREATE INDEX `publikasi_jenis_tahun_idx` ON `publikasi` (`jenis`,`tahun`);--> statement-breakpoint
CREATE INDEX `reset_sandi_pengguna_idx` ON `reset_sandi` (`pengguna_admin_id`);--> statement-breakpoint
CREATE INDEX `reset_sandi_kedaluwarsa_idx` ON `reset_sandi` (`kedaluwarsa`);--> statement-breakpoint
CREATE INDEX `sesi_subjek_idx` ON `sesi` (`jenis`,`subjek_id`);--> statement-breakpoint
CREATE INDEX `sesi_kedaluwarsa_idx` ON `sesi` (`kedaluwarsa`);
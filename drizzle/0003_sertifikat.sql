ALTER TABLE `anggota` ADD `kode_verifikasi` varchar(16);--> statement-breakpoint
ALTER TABLE `pendaftar_kegiatan` ADD `institusi` varchar(200);--> statement-breakpoint
ALTER TABLE `pendaftar_kegiatan` ADD `telepon` varchar(20);--> statement-breakpoint
ALTER TABLE `pendaftar_kegiatan` ADD `sudah_telegram` boolean;--> statement-breakpoint
ALTER TABLE `anggota` ADD CONSTRAINT `anggota_kode_verifikasi_unik` UNIQUE(`kode_verifikasi`);
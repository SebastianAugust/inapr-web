ALTER TABLE `berita` ADD `penulis` varchar(150);--> statement-breakpoint
ALTER TABLE `kegiatan` ADD `biaya` varchar(100);--> statement-breakpoint
ALTER TABLE `kegiatan` ADD `pembicara` json;--> statement-breakpoint
ALTER TABLE `kegiatan` ADD `pendaftaran_ditutup` datetime;--> statement-breakpoint
ALTER TABLE `pesan_kontak` ADD `ip_hash` char(64);--> statement-breakpoint
CREATE INDEX `pesan_kontak_ip_idx` ON `pesan_kontak` (`ip_hash`,`dibuat_pada`);
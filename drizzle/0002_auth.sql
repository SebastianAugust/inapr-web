CREATE TABLE `percobaan_masuk` (
	`kunci` char(64) NOT NULL,
	`gagal` tinyint unsigned NOT NULL DEFAULT 0,
	`terkunci_sampai` datetime,
	`diperbarui_pada` datetime NOT NULL,
	CONSTRAINT `percobaan_masuk_kunci` PRIMARY KEY(`kunci`)
);
--> statement-breakpoint
ALTER TABLE `kode_masuk` MODIFY COLUMN `anggota_id` int;--> statement-breakpoint
CREATE INDEX `percobaan_masuk_diperbarui_idx` ON `percobaan_masuk` (`diperbarui_pada`);
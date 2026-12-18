CREATE TABLE `batas_laju` (
	`id` bigint unsigned AUTO_INCREMENT NOT NULL,
	`kunci` char(64) NOT NULL,
	`waktu` datetime(3) NOT NULL,
	`kedaluwarsa` datetime NOT NULL,
	CONSTRAINT `batas_laju_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE INDEX `batas_laju_kunci_waktu_idx` ON `batas_laju` (`kunci`,`waktu`);--> statement-breakpoint
CREATE INDEX `batas_laju_kedaluwarsa_idx` ON `batas_laju` (`kedaluwarsa`);
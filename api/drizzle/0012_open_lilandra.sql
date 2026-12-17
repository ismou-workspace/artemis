CREATE TABLE `service_keys` (
	`id` text PRIMARY KEY NOT NULL,
	`service` text NOT NULL,
	`position` integer NOT NULL,
	`key` text NOT NULL,
	`updated_by` text NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `service_keys_service_position` ON `service_keys` (`service`,`position`);
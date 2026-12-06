CREATE TABLE `skills` (
	`id` text PRIMARY KEY NOT NULL,
	`account_id` text NOT NULL,
	`anthropic_skill_id` text NOT NULL,
	`version_id` text NOT NULL,
	`name` text NOT NULL,
	`description` text NOT NULL,
	`enabled` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `skills_account_name_index` ON `skills` (`account_id`,`name`);--> statement-breakpoint
CREATE INDEX `skills_anthropic_index` ON `skills` (`anthropic_skill_id`);--> statement-breakpoint
ALTER TABLE `conversations` ADD `skills` text DEFAULT '[]' NOT NULL;--> statement-breakpoint
ALTER TABLE `conversations` ADD `temporary` text;--> statement-breakpoint
ALTER TABLE `conversations` ADD `kept_alive_at` integer;--> statement-breakpoint
CREATE INDEX `conversations_temporary_index` ON `conversations` (`temporary`,`kept_alive_at`);